import type { VenueType } from '../instagram-posts/instagram-post-rules';
import type { MascotPlacement, VideoMascot } from './video-props';

/*
 * The animated capybaras, uploaded by hand to R2 under
 * social-media/assets/mascots/<category>/<name>.webm|.gif: one category per
 * venue type, plus general, dating, intro and outro. A scene takes one of
 * its category's animations at random, avoiding the ones the last videos
 * used; without any, the still capybara the Instagram slides use, which
 * the composition makes move. No I/O.
 */

export type MascotCategory =
  | VenueType
  | 'general'
  | 'dating'
  | 'intro'
  | 'outro';

export const MASCOT_CATEGORIES: readonly MascotCategory[] = [
  'bar',
  'tavern',
  'club',
  'restaurant',
  'cafe',
  'event_venue',
  'general',
  'dating',
  'intro',
  'outro',
];

export type AnimatedFormat = 'webm' | 'gif';

/* Larger files would slow every render that uses them. */
const MAX_ANIMATION_BYTES = 15 * 1024 * 1024;

export interface MascotAsset {
  key: string;
  /** R2's ETag, so that a replaced file isn't served from the cache. */
  etag: string | null;
  category: MascotCategory;
  /** The file name without its extension, e.g. "disco-dance". */
  name: string;
  format: AnimatedFormat;
}

/** Per-file settings from mascots/manifest.json, by "<category>/<name>". */
export type MascotOverrides = Record<
  string,
  { height?: number; placement?: MascotPlacement; disabled?: boolean }
>;

export interface StoredObject {
  key: string;
  etag: string | null;
  size: number;
}

/** The animations among the objects listed under `${prefix}mascots/`. */
export function parseMascotAssets(
  objects: readonly StoredObject[],
  prefix: string,
): MascotAsset[] {
  const root = `${prefix}mascots/`;
  return objects.flatMap((object): MascotAsset[] => {
    if (!object.key.startsWith(root) || object.size > MAX_ANIMATION_BYTES) {
      return [];
    }
    const match = /^([a-z_]+)\/([^/]+)\.(webm|gif)$/i.exec(
      object.key.slice(root.length),
    );
    const category = match?.[1] as MascotCategory | undefined;
    if (!match || !category || !MASCOT_CATEGORIES.includes(category)) {
      return [];
    }
    return [
      {
        key: object.key,
        etag: object.etag,
        category,
        name: match[2],
        format: match[3].toLowerCase() as AnimatedFormat,
      },
    ];
  });
}

/**
 * One asset per animation: where a WebM and a GIF of the same name exist,
 * the preferred format's. Disabled ones are left out.
 */
export function mascotVariations(
  assets: readonly MascotAsset[],
  preferred: AnimatedFormat,
  overrides: MascotOverrides = {},
): MascotAsset[] {
  const byName = new Map<string, MascotAsset>();
  for (const asset of assets) {
    const id = `${asset.category}/${asset.name}`;
    if (overrides[id]?.disabled) continue;
    const kept = byName.get(id);
    if (!kept || (kept.format !== preferred && asset.format === preferred)) {
      byName.set(id, asset);
    }
  }
  return [...byName.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export type MascotScene =
  | { scene: 'intro' }
  | { scene: 'event'; venueType: VenueType }
  | { scene: 'outro' };

/* The categories a scene looks in, in order. */
function categoriesFor(slot: MascotScene): MascotCategory[] {
  if (slot.scene === 'intro') return ['intro', 'general'];
  if (slot.scene === 'outro') return ['outro', 'dating', 'general'];
  return [slot.venueType, 'general'];
}

/**
 * An animation for each scene, or null where none fits. Each takes the
 * first of its categories that has any, then one at random from those
 * neither used earlier in this video nor in `recentKeys` (the last videos'),
 * falling back to ones used before when it must.
 */
export function pickMascots(
  slots: readonly MascotScene[],
  variations: readonly MascotAsset[],
  {
    recentKeys = new Set<string>(),
    random = Math.random,
  }: { recentKeys?: ReadonlySet<string>; random?: () => number } = {},
): (MascotAsset | null)[] {
  const used = new Set<string>();
  return slots.map((slot) => {
    const candidates = categoriesFor(slot)
      .map((category) => variations.filter((v) => v.category === category))
      .find((found) => found.length > 0);
    if (!candidates) return null;
    const tier =
      [
        candidates.filter((v) => !used.has(v.key) && !recentKeys.has(v.key)),
        candidates.filter((v) => !used.has(v.key)),
        candidates,
      ].find((found) => found.length > 0) ?? candidates;
    const pick =
      tier[Math.min(tier.length - 1, Math.floor(random() * tier.length))];
    used.add(pick.key);
    return pick;
  });
}

/** A scene's capybara size and side, unless the manifest says otherwise. */
export const DEFAULT_MASCOT_LAYOUT: Record<
  MascotScene['scene'],
  { height: number; placement: MascotPlacement }
> = {
  intro: { height: 560, placement: 'right' },
  event: { height: 340, placement: 'left' },
  outro: { height: 520, placement: 'left' },
};

/** The still capybara of a scene, in the bundle's public folder. */
export function stillMascotPath(slot: MascotScene): string {
  if (slot.scene === 'intro') return 'mascots/mascot-week.webp';
  if (slot.scene === 'outro') return 'mascots/mascot-app.webp';
  return `mascots/mascot-${slot.venueType.replace('_', '-')}.webp`;
}

/**
 * The scene's capybara for the props: the animation, served from
 * `mediaPath`, or the still one.
 */
export function videoMascot(
  slot: MascotScene,
  asset: MascotAsset | null,
  mediaPath: string | null,
  {
    layout = DEFAULT_MASCOT_LAYOUT[slot.scene],
    overrides = {},
  }: {
    layout?: { height: number; placement: MascotPlacement };
    overrides?: MascotOverrides;
  } = {},
): VideoMascot {
  const override = asset
    ? overrides[`${asset.category}/${asset.name}`]
    : undefined;
  return {
    src: asset && mediaPath ? mediaPath : stillMascotPath(slot),
    format: asset && mediaPath ? asset.format : 'still',
    height: override?.height ?? layout.height,
    placement: override?.placement ?? layout.placement,
  };
}

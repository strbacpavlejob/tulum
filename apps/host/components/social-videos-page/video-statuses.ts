import type {
  SocialVideo,
  SocialVideoPublication,
  SocialVideoPublicationStatus,
  SocialVideoTheme,
} from "@/lib/api-client";

type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

export const THEMES: SocialVideoTheme[] = [
  "week",
  "culture",
  "food",
  "bars",
  "clubs",
  "tonight",
];

// What waits for an admin stands out, failures are red, finished ones quiet.
export const PUBLICATION_BADGES: Record<
  SocialVideoPublicationStatus,
  BadgeVariant
> = {
  awaiting_approval: "default",
  manual: "default",
  ready: "secondary",
  publishing: "secondary",
  processing: "secondary",
  unknown: "secondary",
  failed: "destructive",
  published: "outline",
  abandoned: "outline",
};

export const RENDER_BADGES: Record<SocialVideo["renderStatus"], BadgeVariant> =
  {
    pending: "secondary",
    rendering: "secondary",
    rendered: "outline",
    failed: "destructive",
    abandoned: "outline",
  };

/**
 * The steps the API accepts for a publication in its status
 * (docs/social-videos.md): approving waits for nothing else, Instagram may
 * be publishing or processing a reel (those are left alone), and trying
 * again needs the file, which goes once every platform is done.
 */
export function availableActions(
  video: SocialVideo,
  publication: SocialVideoPublication,
) {
  const { status } = publication;
  return {
    approve: status === "awaiting_approval",
    confirm: publication.mode === "manual" && status === "manual",
    abandon: ["awaiting_approval", "ready", "failed", "manual"].includes(
      status,
    ),
    retry:
      (status === "failed" || status === "abandoned") &&
      video.videoUrl !== null,
  };
}

/*
 * The venue capacity research script. It reads venues from Supabase and
 * never writes there (AGENTS.md): what it finds goes to files for review,
 * with a data fix to apply by hand. It can be stopped and run again: every
 * Google Maps answer and web page stays on disk, so a venue is looked up
 * once, and results are kept per venue across runs.
 *
 *   pnpm --dir apps/api venue-capacity:research --dry-run
 *   pnpm --dir apps/api venue-capacity:research --batch 20 --max-charge 0.5
 *
 * docs/scrapers.md#venue-capacity explains the options and the rules.
 */
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ApifyClient } from 'apify-client';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'fs';
import { basename, join, resolve } from 'path';
import { googleMapsSearchUrl } from '../../venue-pictures/venue-picture-lookup.service';
import { assessCapacity } from './capacity-assessment';
import { matchPlace } from './place-match';
import {
  automaticEvidence,
  curatedEvidence,
  CuratedVenue,
} from './research-evidence';
import { toCsv, toDataFixSql, VenueResearch } from './research-export';
import {
  InstagramRecord,
  isOwnSite,
  PlaceRecord,
  SiteReader,
  toInstagramRecord,
  toPlaceRecord,
} from './research-sources';

const MAPS_ACTOR = 'compass/crawler-google-places';
/** The actor's free-plan prices (pay per event), 20 Dec 2026. */
const PRICE = { place: 0.004, details: 0.002, review: 0.0005, image: 0.0005 };
const PAGE_ROWS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface Options {
  batch: number;
  venues: string[];
  types: string[];
  allVenues: boolean;
  includeHostVenues: boolean;
  refreshDays: number;
  retryFailed: boolean;
  dryRun: boolean;
  apify: boolean;
  maxCharge: number;
  reviews: number;
  images: number;
  mapsDatasets: string[];
  instagramDatasets: string[];
  evidence: string | null;
  out: string;
  sql: string | null;
  title: string;
}

interface Venue {
  id: string;
  name: string;
  venue_type: string;
  address: string;
  latitude: number;
  longitude: number;
  scraper: string | null;
  capacity_status?: string;
  venue_contacts: { instagram_handle: string | null } | null;
}

type Rows = PromiseLike<{
  data: unknown;
  error: { code?: string; message: string } | null;
}>;

function parseOptions(argv: string[]): Options {
  const options: Options = {
    batch: 20,
    venues: [],
    types: ['club', 'event_venue', 'bar', 'tavern', 'restaurant', 'cafe'],
    allVenues: false,
    includeHostVenues: false,
    refreshDays: 180,
    retryFailed: false,
    dryRun: false,
    apify: true,
    maxCharge: 0.5,
    reviews: 10,
    images: 8,
    mapsDatasets: [],
    instagramDatasets: [],
    evidence: null,
    out: 'out/venue-capacity',
    sql: null,
    title: 'venue capacity research',
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = () => {
      const next = argv[++i];
      if (next === undefined) throw new Error(`${flag} needs a value`);
      return next;
    };
    const list = () =>
      value()
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    if (flag === '--batch') options.batch = Number(value());
    else if (flag === '--venues') options.venues = list();
    else if (flag === '--types') options.types = list();
    else if (flag === '--all-venues') options.allVenues = true;
    else if (flag === '--include-host-venues') options.includeHostVenues = true;
    else if (flag === '--refresh-days') options.refreshDays = Number(value());
    else if (flag === '--retry-failed') options.retryFailed = true;
    else if (flag === '--dry-run') options.dryRun = true;
    else if (flag === '--no-apify') options.apify = false;
    else if (flag === '--max-charge') options.maxCharge = Number(value());
    else if (flag === '--reviews') options.reviews = Number(value());
    else if (flag === '--images') options.images = Number(value());
    else if (flag === '--maps-dataset') options.mapsDatasets.push(value());
    else if (flag === '--instagram-dataset') {
      options.instagramDatasets.push(value());
    } else if (flag === '--evidence') options.evidence = value();
    else if (flag === '--out') options.out = value();
    else if (flag === '--sql') options.sql = value();
    else if (flag === '--title') options.title = value();
    else if (flag !== '--') throw new Error(`Unknown option ${flag}`);
  }
  if (!(options.batch > 0) || !(options.maxCharge >= 0)) {
    throw new Error('--batch must be above 0 and --max-charge 0 or more');
  }
  return options;
}

/** apps/api/.env, without overriding what the shell set. */
function loadEnv(file: string) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

function readJson<T>(file: string, fallback: T): T {
  return existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as T)
    : fallback;
}

async function readAll<T>(
  page: (from: number, to: number) => Rows,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await page(from, from + PAGE_ROWS - 1);
    if (error) {
      throw Object.assign(new Error(error.message), { code: error.code });
    }
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE_ROWS) return rows;
  }
}

/** Every venue, read only; capacity_status once the migration is in. */
async function readVenues(db: SupabaseClient): Promise<Venue[]> {
  const read = (extra: string) =>
    readAll<Venue>((from, to) =>
      db
        .from('venues')
        .select(
          `id, name, venue_type, address, latitude, longitude, scraper, venue_contacts(instagram_handle)${extra}`,
        )
        .order('id')
        .range(from, to),
    );
  try {
    return await read(', capacity_status');
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';
    if (!['42703', 'PGRST204'].includes(code)) throw error;
    return read('');
  }
}

/** Active events that aren't over, with what they say. */
function readUpcomingEvents(db: SupabaseClient) {
  const now = new Date().toISOString();
  return readAll<{ venue_id: string; title: string; description: string }>(
    (from, to) =>
      db
        .from('events')
        .select('venue_id, title, description')
        .eq('status', 'active')
        .gte('end_date_time', now)
        .order('id')
        .range(from, to),
  );
}

/**
 * Every item of the datasets kept in dir: each run's own, and those asked
 * for, copied in first from a JSON file or downloaded once by Apify dataset
 * id (reading a dataset is free).
 */
async function loadDatasets(
  sources: string[],
  apify: ApifyClient | null,
  dir: string,
): Promise<Record<string, unknown>[]> {
  mkdirSync(dir, { recursive: true });
  for (const source of sources) {
    const isFile = existsSync(source);
    const file = join(dir, isFile ? basename(source) : `${source}.json`);
    if (existsSync(file)) continue;
    if (!isFile && !apify) {
      throw new Error(`No file ${source}, and no APIFY_API_TOKEN to read it`);
    }
    const items = isFile
      ? readJson<unknown[]>(source, [])
      : (await apify!.dataset(source).listItems()).items;
    writeFileSync(file, JSON.stringify(items));
  }
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .flatMap((name) =>
      readJson<Record<string, unknown>[]>(join(dir, name), []),
    );
}

/** One record per Google place: the one with the most reviews and photos. */
function richest(places: PlaceRecord[]): PlaceRecord[] {
  const size = (place: PlaceRecord) =>
    place.reviews.length + place.images.length;
  const byId = new Map<string, PlaceRecord>();
  const rest: PlaceRecord[] = [];
  for (const place of places) {
    if (!place.placeId) rest.push(place);
    else {
      const kept = byId.get(place.placeId);
      if (!kept || size(place) > size(kept)) byId.set(place.placeId, place);
    }
  }
  return [...byId.values(), ...rest];
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  loadEnv(resolve('.env'));
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APIFY_API_TOKEN } =
    process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (apps/api/.env)',
    );
  }
  // Reads only: nothing below calls insert, update, upsert, delete or rpc.
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const apify = APIFY_API_TOKEN
    ? new ApifyClient({ token: APIFY_API_TOKEN })
    : null;

  const out = resolve(options.out);
  const storeFile = join(out, 'results.json');
  const store = readJson<{ venues: Record<string, VenueResearch> }>(storeFile, {
    venues: {},
  });
  const curated = options.evidence
    ? readJson<{ venues: Record<string, CuratedVenue> }>(
        resolve(options.evidence),
        { venues: {} },
      ).venues
    : {};

  const [venues, events] = await Promise.all([
    readVenues(db),
    readUpcomingEvents(db),
  ]);
  const eventsByVenue = new Map<
    string,
    { title: string; description: string }[]
  >();
  for (const event of events) {
    const list = eventsByVenue.get(event.venue_id) ?? [];
    eventsByVenue.set(event.venue_id, [...list, event]);
  }
  const upcoming = (venue: Venue) => eventsByVenue.get(venue.id)?.length ?? 0;

  // The batch: the venues asked for, or the next ones by type and events.
  const now = Date.now();
  const due = (venue: Venue) => {
    const done = store.venues[venue.id];
    if (!done) return true;
    if (done.outcome === 'failed') return options.retryFailed;
    return now - Date.parse(done.researchedAt) > options.refreshDays * DAY_MS;
  };
  const priority = (a: Venue, b: Venue) =>
    options.types.indexOf(a.venue_type) - options.types.indexOf(b.venue_type) ||
    upcoming(b) - upcoming(a) ||
    a.name.localeCompare(b.name);
  const manual = venues.filter((venue) => venue.capacity_status === 'manual');
  const batch = (
    options.venues.length
      ? venues.filter((venue) => options.venues.includes(venue.id))
      : venues
          .filter((v) => options.includeHostVenues || v.scraper !== null)
          .filter((v) => options.allVenues || eventsByVenue.has(v.id))
          .filter((v) => options.types.includes(v.venue_type))
          .filter(due)
  )
    .filter((venue) => venue.capacity_status !== 'manual')
    .sort(priority)
    .slice(0, options.batch);

  const datasetsDir = join(out, 'datasets');
  let places = richest(
    (await loadDatasets(options.mapsDatasets, apify, join(datasetsDir, 'maps')))
      .map((item) => toPlaceRecord(item))
      .filter((place): place is PlaceRecord => place !== null),
  );
  const profiles = new Map<string, InstagramRecord>();
  for (const item of await loadDatasets(
    options.instagramDatasets,
    apify,
    join(datasetsDir, 'instagram'),
  )) {
    const profile = toInstagramRecord(item);
    if (profile) profiles.set(profile.username, profile);
  }

  // A venue is looked up once; its marker says when. The places themselves
  // stay in the datasets, so better matching later costs nothing.
  const lookedUp = (venue: Venue) =>
    existsSync(join(out, 'maps', `${venue.id}.json`));
  const knownPlaceId = (venue: Venue) =>
    matchPlace(venue, places).place?.placeId ?? null;
  const lookups = batch.filter((venue) => !lookedUp(venue));
  const perPlace =
    PRICE.place +
    PRICE.details +
    options.reviews * PRICE.review +
    options.images * PRICE.image;

  console.log(
    `${venues.length} venues, ${manual.length} classified by hand (skipped).`,
  );
  console.log(`Batch of ${batch.length}:`);
  for (const venue of batch) {
    const how = !lookups.includes(venue)
      ? 'cached'
      : knownPlaceId(venue)
        ? 'place id'
        : 'search';
    console.log(
      `  ${venue.venue_type.padEnd(11)} ${String(upcoming(venue)).padStart(3)} events  ${how.padEnd(8)}  ${venue.name}`,
    );
  }
  console.log(
    `Google Maps lookups: ${lookups.length}, about $${(lookups.length * perPlace).toFixed(3)} ` +
      `($${perPlace.toFixed(4)} each with ${options.reviews} reviews and ${options.images} images); cap $${options.maxCharge}.`,
  );
  if (options.dryRun) {
    console.log('Dry run: nothing looked up, fetched or written.');
    return;
  }
  mkdirSync(join(out, 'maps'), { recursive: true });

  // One Apify run for the batch's lookups, within the cap.
  const failedLookups = new Set<string>();
  if (lookups.length && options.apify) {
    if (!apify) throw new Error('APIFY_API_TOKEN is not set; use --no-apify');
    const limits = await apify.user().limits();
    const used = limits?.current.monthlyUsageUsd ?? Infinity;
    const ceiling = limits?.limits.maxMonthlyUsageUsd ?? 0;
    if (used + options.maxCharge > ceiling) {
      throw new Error(
        `Apify has used $${used.toFixed(2)} of $${ceiling}; a $${options.maxCharge} cap could pass it`,
      );
    }
    const placeIds = lookups
      .map(knownPlaceId)
      .filter((id): id is string => id !== null);
    const searched = lookups.filter((venue) => !knownPlaceId(venue));
    const run = await apify.actor(MAPS_ACTOR).call(
      {
        placeIds,
        startUrls: searched.map((venue) => ({
          url: googleMapsSearchUrl(venue),
        })),
        maxCrawledPlacesPerSearch: 1,
        language: 'en',
        scrapePlaceDetailPage: true,
        maxReviews: options.reviews,
        reviewsSort: 'mostRelevant',
        scrapeReviewsPersonalData: false,
        maxImages: options.images,
        scrapeImageAuthors: false,
      },
      { maxTotalChargeUsd: options.maxCharge, timeout: 30 * 60, log: null },
    );
    const { items } = await apify.dataset(run.defaultDatasetId).listItems();
    writeFileSync(
      join(datasetsDir, 'maps', `${run.defaultDatasetId}.json`),
      JSON.stringify(items),
    );
    const found = items
      .map((item) => toPlaceRecord(item))
      .filter((place): place is PlaceRecord => place !== null);
    places = richest([...found, ...places]);
    // Apify settles a run's charge a little after it ends: the pilot's read
    // $0.207 on return and $0.294 a minute later. Read it again for the log,
    // and check the run's page for the final figure.
    const settled = (await apify.run(run.id).get()) ?? run;
    console.log(
      `Apify run ${run.id}: ${run.status}, ${found.length} places, ` +
        `$${(settled.usageTotalUsd ?? 0).toFixed(3)} charged so far.`,
    );
    const complete = run.status === 'SUCCEEDED';
    for (const venue of lookups) {
      // A run stopped by its cap or timeout says nothing of the rest.
      if (!complete && !matchPlace(venue, found).place) {
        failedLookups.add(venue.id);
        continue;
      }
      writeFileSync(
        join(out, 'maps', `${venue.id}.json`),
        JSON.stringify({ at: new Date().toISOString(), run: run.id }),
      );
    }
  }

  const sites = new SiteReader(join(out, 'web'));
  const placeOwners = new Map<string, string[]>();
  const researched: VenueResearch[] = [];
  for (const venue of batch) {
    const warnings: string[] = [];
    const match = matchPlace(venue, places);
    const place = match.place;
    if (!place) warnings.push('no Google Maps place matched the venue');
    const handle = venue.venue_contacts?.instagram_handle?.toLowerCase();
    const instagram = handle ? (profiles.get(handle) ?? null) : null;
    const siteUrl = [place?.website, ...(instagram?.externalUrls ?? [])].find(
      (url): url is string => !!url && isOwnSite(url),
    );
    const site = siteUrl
      ? await sites.readSite(siteUrl)
      : { pages: [], warnings: [] };
    warnings.push(...site.warnings);

    const entry = curated[venue.id] ?? {};
    if (entry.name && entry.name !== venue.name) {
      warnings.push(`the evidence file calls it "${entry.name}"`);
    }
    const rejected = new Set(entry.reject ?? []);
    const evidence = [
      ...automaticEvidence({
        place,
        instagram,
        sitePages: site.pages,
        events: eventsByVenue.get(venue.id) ?? [],
      }).filter((item) => !rejected.has(item.id)),
      ...curatedEvidence(venue.id, entry),
    ];
    if (place?.placeId) {
      const owners = placeOwners.get(place.placeId) ?? [];
      placeOwners.set(place.placeId, [...owners, venue.name]);
    }
    const failed = failedLookups.has(venue.id);
    const assessment = assessCapacity(evidence, {
      hasUpcomingEvents: eventsByVenue.has(venue.id),
      reviewReasons: [
        ...(match.reviewReason ? [match.reviewReason] : []),
        ...(entry.reviewReasons ?? []),
      ],
      notes: entry.notes,
    });
    researched.push({
      venueId: venue.id,
      name: venue.name,
      venueType: venue.venue_type,
      address: venue.address,
      upcomingEvents: upcoming(venue),
      place: place && {
        title: place.title,
        placeId: place.placeId,
        url: place.url,
        distanceMeters:
          match.distanceMeters === null
            ? null
            : Math.round(match.distanceMeters),
        website: place.website,
      },
      photos: [
        ...(place?.images ?? []).slice(0, 8),
        ...(instagram?.posts ?? [])
          .filter((post) => post.image && !post.isVideo)
          .map((post) => post.image!)
          .slice(0, 6),
      ],
      evidence,
      assessment,
      researchedAt: new Date().toISOString(),
      outcome: failed
        ? 'failed'
        : assessment.status === 'needs_review' ||
            assessment.category === 'UNKNOWN'
          ? 'uncertain'
          : 'success',
      warnings: failed
        ? [...warnings, 'the Google Maps lookup did not finish']
        : warnings,
    });
  }

  // Two venues on one Google place may be one venue listed twice.
  for (const research of researched) {
    const placeId = research.place?.placeId;
    const others = (placeId ? (placeOwners.get(placeId) ?? []) : []).filter(
      (name) => name !== research.name,
    );
    if (!others.length) continue;
    research.assessment.reviewReasons.push(
      `shares its Google place with ${others.join(', ')} (listed twice?)`,
    );
    research.assessment.status = 'needs_review';
    if (research.outcome === 'success') research.outcome = 'uncertain';
  }

  for (const research of researched) {
    store.venues[research.venueId] = research;
  }
  const all = Object.values(store.venues).sort(
    (a, b) =>
      b.upcomingEvents - a.upcomingEvents || a.name.localeCompare(b.name),
  );
  const generatedAt = new Date().toISOString();
  writeFileSync(
    storeFile,
    JSON.stringify({ generatedAt, venues: store.venues }, null, 2),
  );
  writeFileSync(join(out, 'results.csv'), toCsv(all));
  const sql = toDataFixSql(all, { title: options.title, generatedAt });
  writeFileSync(join(out, 'data-fix.sql'), sql);
  if (options.sql) writeFileSync(resolve(options.sql), sql);

  for (const research of researched) {
    const a = research.assessment;
    appendFileSync(
      join(out, 'log.jsonl'),
      JSON.stringify({
        at: research.researchedAt,
        venueId: research.venueId,
        name: research.name,
        outcome: research.outcome,
        category: a.category,
        confidence: a.confidence,
        reviewReasons: a.reviewReasons,
        warnings: research.warnings,
      }) + '\n',
    );
    console.log(
      `${research.outcome.padEnd(9)} ${a.category.padEnd(7)} ${a.confidence.padEnd(7)} ${research.name}` +
        (a.reviewReasons.length ? `  (${a.reviewReasons.join('; ')})` : ''),
    );
  }
  console.log(
    `Wrote ${out}: results.json, results.csv, data-fix.sql, log.jsonl ` +
      `(${all.length} venues researched so far).`,
  );
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});

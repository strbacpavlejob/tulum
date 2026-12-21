import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { displayName } from "@/components/stickers-page/sticker-copy";
import { getPublicVenue } from "@/components/venue-stickers-page/public-venue";
import {
  pageLanguage,
  VENUE_STICKERS_COPY,
} from "@/components/venue-stickers-page/venue-stickers-copy";
import { VenueStickersPreview } from "@/components/venue-stickers-page/venue-stickers-preview";

interface VenueStickersPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
}

/* The guest site's picture, as the root layout's; a page's openGraph
 * replaces the layout's whole. */
const SHARE_IMAGE = "/guest/opengraph-image";

export async function generateMetadata({
  params,
  searchParams,
}: VenueStickersPageProps): Promise<Metadata> {
  const [{ id }, { lang }] = await Promise.all([params, searchParams]);
  const venue = await getPublicVenue(id);
  // Each venue's page is for that venue, linked from a message to it.
  const robots = { index: false, follow: false };
  if (!venue) return { robots };
  const copy = VENUE_STICKERS_COPY[pageLanguage(lang)];
  const title = `tulum × ${displayName(venue.name)} · ${copy.title}`;
  return {
    title,
    description: copy.lead,
    robots,
    openGraph: {
      title,
      description: copy.lead,
      type: "website",
      siteName: "Tulum",
      images: [{ url: SHARE_IMAGE, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: copy.lead,
      images: [SHARE_IMAGE],
    },
  };
}

/**
 * The stickers a venue would get, before they are printed: its door and
 * mirror stickers in Serbian, Russian and English, close up or in place,
 * linked from the Outreach page's messages (docs/business-logic.md). Public,
 * so a venue opens it from Instagram without an account.
 */
export default async function VenueStickersPage({
  params,
  searchParams,
}: VenueStickersPageProps) {
  const [{ id }, { lang }] = await Promise.all([params, searchParams]);
  const venue = await getPublicVenue(id);
  if (!venue) notFound();
  return (
    <VenueStickersPreview
      venue={{
        id: venue.id,
        name: displayName(venue.name),
        type: venue.venue_type,
      }}
      language={pageLanguage(lang)}
    />
  );
}

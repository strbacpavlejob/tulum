"use client";

import { useMemo, useState } from "react";
import {
  IconBrandInstagram,
  IconMail,
  IconMessageCircle,
  IconSticker,
} from "@tabler/icons-react";
import { useUser } from "@clerk/nextjs";
import { useTranslation } from "react-i18next";
import { VenuePicker } from "@/components/common/venue-picker";
import { displayName } from "@/components/stickers-page/sticker-copy";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { venueStickersUrl } from "@/components/venue-stickers-page/venue-stickers-copy";
import { getVenueContact } from "@/lib/api-client";
import type { Venue } from "@/lib/types/database";
import { MessageBox } from "./message-box";
import {
  eventDate,
  instagramUsername,
  OUTREACH_LANGUAGES,
  outreachMessages,
  SENDER_PLACEHOLDER,
  shortTitle,
  type OutreachLanguage,
  type VenueEvents,
} from "./outreach-copy";

interface OutreachGeneratorProps {
  venues: Venue[];
  /** Each venue's events in the next month, by venue id. */
  venueEvents: Map<string, VenueEvents>;
}

/**
 * Writes a venue's first Instagram message, a follow-up and an email, in
 * Serbian, English or Russian, with the venue's name, how many events it has
 * on Tulum and the link to its stickers' page, and links to the venue's
 * Instagram profile and messages.
 */
export function OutreachGenerator({
  venues,
  venueEvents,
}: OutreachGeneratorProps) {
  const { t } = useTranslation();
  const { user } = useUser();
  const [withEvents, setWithEvents] = useState(true);
  const [venue, setVenue] = useState<Venue | null>(null);
  const [language, setLanguage] = useState<OutreachLanguage>("sr");
  // Null until edited: the signed-in admin's first name.
  const [sender, setSender] = useState<string | null>(null);
  // Each picked venue's Instagram username; null when it has none.
  const [usernames, setUsernames] = useState<Record<string, string | null>>({});
  const copy = (key: string) => `dashboard.outreachPage.${key}`;

  const listed = useMemo(
    () =>
      withEvents
        ? venues.filter((item) => venueEvents.has(item.id ?? ""))
        : venues,
    [venues, venueEvents, withEvents],
  );

  const pickVenue = (next: Venue | null) => {
    setVenue(next);
    const id = next?.id;
    if (!id || id in usernames) return;
    getVenueContact(id).then(
      (contact) =>
        setUsernames((known) => ({
          ...known,
          [id]: instagramUsername(
            (contact as { instagram_handle?: unknown } | null)
              ?.instagram_handle,
          ),
        })),
      () => setUsernames((known) => ({ ...known, [id]: null })),
    );
  };

  const senderName = sender ?? user?.firstName ?? "";
  const stats = venue?.id ? venueEvents.get(venue.id) : undefined;
  const nextEvent = stats
    ? {
        count: stats.count,
        next: shortTitle(stats.next.title),
        date: eventDate(stats.next.start_date_time, language),
      }
    : null;
  const stickersUrl = venue?.id ? venueStickersUrl(venue.id, language) : null;
  const messages =
    venue && stickersUrl
      ? outreachMessages(language, {
          venue: displayName(venue.name),
          sender: senderName.trim() || SENDER_PLACEHOLDER[language],
          events: stats?.count ?? 0,
          stickersUrl,
        })
      : null;
  const username = venue?.id ? usernames[venue.id] : undefined;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start">
      <Card>
        <CardHeader>
          <CardTitle>{t(copy("venue.title"))}</CardTitle>
          <CardDescription>{t(copy("venue.description"))}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Switch
              id="outreach-with-events"
              checked={withEvents}
              onCheckedChange={setWithEvents}
            />
            <Label htmlFor="outreach-with-events" className="font-normal">
              {t(copy("venue.withEvents"))}
            </Label>
          </div>
          <VenuePicker
            venues={listed}
            selectedId={venue?.id ?? null}
            onSelect={pickVenue}
            note={(item) => {
              const count = venueEvents.get(item.id ?? "")?.count;
              return count ? t(copy("venue.events"), { count }) : null;
            }}
          />
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{t(copy("message.title"))}</CardTitle>
            <CardDescription>{t(copy("message.description"))}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            <div className="flex flex-wrap items-end gap-4">
              <div className="flex flex-col gap-2">
                <Label>{t(copy("message.language"))}</Label>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={language}
                  onValueChange={(value) => {
                    if (value) setLanguage(value as OutreachLanguage);
                  }}
                >
                  {OUTREACH_LANGUAGES.map((item) => (
                    <ToggleGroupItem
                      key={item}
                      value={item}
                      className="data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary px-4"
                    >
                      {t(copy(`message.languages.${item}`))}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="outreach-sender">
                  {t(copy("message.sender"))}
                </Label>
                <Input
                  id="outreach-sender"
                  value={senderName}
                  onChange={(event) => setSender(event.target.value)}
                  placeholder={SENDER_PLACEHOLDER[language]}
                  className="w-56"
                />
              </div>
            </div>
            {venue ? (
              <>
                <p className="text-muted-foreground">
                  {nextEvent
                    ? t(copy("message.facts"), {
                        count: nextEvent.count,
                        event: nextEvent.next,
                        date: nextEvent.date,
                      })
                    : t(copy("message.noEvents"))}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {stickersUrl ? (
                    <Button variant="outline" size="sm" asChild>
                      <a
                        href={stickersUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <IconSticker />
                        {t(copy("message.openStickers"))}
                      </a>
                    </Button>
                  ) : null}
                  {username === undefined ? (
                    <span className="text-muted-foreground">
                      {t(copy("message.loadingInstagram"))}
                    </span>
                  ) : username === null ? (
                    <span className="text-muted-foreground">
                      {t(copy("message.noInstagram"))}
                    </span>
                  ) : (
                    <>
                      <Button variant="outline" size="sm" asChild>
                        <a
                          href={`https://www.instagram.com/${username}/`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <IconBrandInstagram />@{username}
                        </a>
                      </Button>
                      {/* ig.me opens a chat with the account; Instagram
                          takes no message text in a link, so copy first. */}
                      <Button variant="outline" size="sm" asChild>
                        <a
                          href={`https://ig.me/m/${username}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <IconMessageCircle />
                          {t(copy("message.openDm"))}
                        </a>
                      </Button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <p className="text-muted-foreground">
                {t(copy("message.pickVenue"))}
              </p>
            )}
          </CardContent>
        </Card>

        {messages ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle>{t(copy("dm.title"))}</CardTitle>
                <CardDescription>{t(copy("dm.description"))}</CardDescription>
              </CardHeader>
              <CardContent>
                <MessageBox text={messages.dm} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t(copy("followUp.title"))}</CardTitle>
                <CardDescription>
                  {t(copy("followUp.description"))}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <MessageBox text={messages.followUp} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t(copy("email.title"))}</CardTitle>
                <CardDescription>
                  {t(copy("email.description"))}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <MessageBox
                  label={t(copy("email.subject"))}
                  text={messages.emailSubject}
                />
                <MessageBox text={messages.emailBody} />
                <Button variant="outline" className="self-start" asChild>
                  <a
                    href={`mailto:?subject=${encodeURIComponent(messages.emailSubject)}&body=${encodeURIComponent(messages.emailBody.replace(/\n/g, "\r\n"))}`}
                  >
                    <IconMail />
                    {t(copy("email.openMail"))}
                  </a>
                </Button>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
    </div>
  );
}

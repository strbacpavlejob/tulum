import { describe, expect, it } from '@jest/globals';
import { INSTAGRAM_MUSIC_SEARCHES } from './instagram-music';
import { socialVideoConfig } from './social-video-config';

describe('socialVideoConfig', () => {
  it('publishes the daily reel with Instagram music, and spends nothing', () => {
    const { config, warnings } = socialVideoConfig({});

    expect(config).toMatchObject({
      enabled: true,
      dryRun: false,
      instagram: true,
      requireApproval: false,
      instagramMusic: true,
      instagramMusicSearches: INSTAGRAM_MUSIC_SEARCHES,
      trendingMusic: false,
      apify: false,
      monthlyApiBudgetUsd: 0,
      timeZone: 'Europe/Belgrade',
      generateAt: '09:00',
      publishAt: '12:00',
      minEvents: 3,
      maxEvents: 5,
      width: 1080,
      height: 1920,
      fps: 30,
      renderConcurrency: 1,
      renderTimeoutMs: 600_000,
      maxRetries: 3,
      retentionHours: 72,
      assetsPrefix: 'social-media/assets/',
      tempPrefix: 'social-media/temp/',
      templates: ['night', 'pop'],
      reminderThemes: ['tonight'],
      remotionLicenseKey: null,
      chromiumGl: null,
      parallelEncoding: false,
    });
    expect(config.schedule.byWeekday.size).toBe(6);
    expect(config).not.toHaveProperty('tiktok');
    expect(warnings).toEqual([]);
  });

  it('reads every setting', () => {
    const { config, warnings } = socialVideoConfig({
      SOCIAL_VIDEO_ENABLED: 'false',
      SOCIAL_VIDEO_DRY_RUN: 'true',
      SOCIAL_VIDEO_INSTAGRAM_ENABLED: '0',
      SOCIAL_VIDEO_REQUIRE_APPROVAL: 'on',
      SOCIAL_VIDEO_INSTAGRAM_MUSIC: 'no',
      SOCIAL_VIDEO_INSTAGRAM_MUSIC_SEARCHES:
        '{"tavern":["narodna"," kafana "]}',
      SOCIAL_VIDEO_SCHEDULE: 'fri:clubs',
      SOCIAL_VIDEO_GENERATE_AT: '8:30',
      SOCIAL_VIDEO_PUBLISH_AT: '13:15',
      SOCIAL_VIDEO_MIN_EVENTS: '2',
      SOCIAL_VIDEO_MAX_EVENTS: '4',
      SOCIAL_VIDEO_RENDER_TIMEOUT_SECONDS: '300',
      SOCIAL_VIDEO_TEMP_RETENTION_HOURS: '24',
      SOCIAL_VIDEO_TEMPLATES: 'pop',
      SOCIAL_VIDEO_REMINDER_THEMES: '',
      SOCIAL_VIDEO_TRENDS_APIFY_INPUT: '{"country":"RS"}',
      SOCIAL_VIDEO_MUSIC_REFRESH_AT: 'tue 06:00',
      SOCIAL_VIDEO_REMOTION_LICENSE_KEY: 'rm_sec_x',
      SOCIAL_VIDEO_CHROMIUM_GL: 'swangle',
    });

    expect(warnings).toEqual([]);
    expect(config).toMatchObject({
      enabled: false,
      dryRun: true,
      instagram: false,
      requireApproval: true,
      instagramMusic: false,
      generateAt: '08:30',
      publishAt: '13:15',
      minEvents: 2,
      maxEvents: 4,
      renderTimeoutMs: 300_000,
      retentionHours: 24,
      templates: ['pop'],
      reminderThemes: [],
      trendsInput: { country: 'RS' },
      musicRefreshAt: { weekday: 2, time: '06:00' },
      remotionLicenseKey: 'rm_sec_x',
      chromiumGl: 'swangle',
    });
    expect(config.instagramMusicSearches.tavern).toEqual(['narodna', 'kafana']);
    expect(config.instagramMusicSearches.club).toEqual(
      INSTAGRAM_MUSIC_SEARCHES.club,
    );
  });

  it('warns about values it cannot use and keeps the defaults', () => {
    const { config, warnings } = socialVideoConfig({
      SOCIAL_VIDEO_ENABLED: 'maybe',
      SOCIAL_VIDEO_MAX_EVENTS: '50',
      SOCIAL_VIDEO_PUBLISH_AT: 'noon',
      SOCIAL_VIDEO_TIMEZONE: 'Mars/Olympus',
      SOCIAL_VIDEO_TRENDS_APIFY_INPUT: '[1]',
      SOCIAL_VIDEO_INSTAGRAM_MUSIC_SEARCHES: '{"discotheque":["x"]}',
    });

    expect(config).toMatchObject({
      enabled: true,
      maxEvents: 5,
      publishAt: '12:00',
      timeZone: 'Europe/Belgrade',
      instagramMusicSearches: INSTAGRAM_MUSIC_SEARCHES,
    });
    expect(warnings).toHaveLength(6);
    expect(warnings).toContain(
      'SOCIAL_VIDEO_INSTAGRAM_MUSIC_SEARCHES left out discotheque',
    );
  });

  it('never lets the temporary folder reach the permanent assets', () => {
    const { config, warnings } = socialVideoConfig({
      SOCIAL_VIDEO_ASSETS_PREFIX: 'social-media/',
      SOCIAL_VIDEO_TEMP_PREFIX: 'social-media/temp',
    });

    expect(config.tempPrefix).toBe('social-media/temp/');
    expect(warnings[0]).toMatch(/overlaps the assets/);
  });

  it('raises the maximum to the minimum', () => {
    const { config } = socialVideoConfig({
      SOCIAL_VIDEO_MIN_EVENTS: '4',
      SOCIAL_VIDEO_MAX_EVENTS: '3',
    });

    expect(config.maxEvents).toBe(4);
  });
});

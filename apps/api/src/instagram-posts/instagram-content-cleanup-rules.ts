import { InstagramApiError } from './instagram-graph.service';

/*
 * The rules for taking expired posts down (instagram-content-cleanup.service.ts):
 * the settings, how long a failed deletion waits, and what Instagram's
 * errors mean for a post. docs/instagram-content-lifecycle.md#cleanup.
 */

/**
 * manual: due posts go on a list for a person to archive or delete in the
 * app. api: they are deleted through Instagram's API, which needs
 * INSTAGRAM_DELETE_ACCESS_TOKEN (a Facebook Login user token).
 */
export type CleanupMethod = 'manual' | 'api';

export interface CleanupSettings {
  /** INSTAGRAM_CLEANUP_ENABLED: off unless set. */
  enabled: boolean;
  /** INSTAGRAM_CLEANUP_METHOD: manual unless set to api. */
  method: CleanupMethod;
  /** INSTAGRAM_CLEANUP_INTERVAL_MINUTES: how often it runs, 5 to 1440. */
  intervalMinutes: number;
  /** INSTAGRAM_CLEANUP_MAX_PER_RUN: posts a run takes, 1 to 10. */
  maxPerRun: number;
  /** INSTAGRAM_CLEANUP_MAX_ATTEMPTS: deletions tried before the manual list, 1 to 10. */
  maxAttempts: number;
  /** Values that were left at their defaults, and why. */
  warnings: string[];
}

export const DEFAULT_CLEANUP_INTERVAL_MINUTES = 60;
export const DEFAULT_CLEANUP_MAX_PER_RUN = 3;
export const DEFAULT_CLEANUP_MAX_ATTEMPTS = 5;

/* A failed deletion waits 30 minutes, then twice as long each time, at
 * most a day. */
const FIRST_RETRY_MINUTES = 30;
const MAX_RETRY_MINUTES = 24 * 60;

/* Rate limits: application, user, page and custom. */
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);

/* The token is expired, revoked or lacks a permission: every deletion
 * would fail the same way. */
const TOKEN_CODES = new Set([10, 190, 200]);
const TOKEN_SUBCODES = new Set([2207005, 2207006]);

/* Instagram can't delete this kind of media (ads, for one). */
const UNSUPPORTED_SUBCODE = 2207073;

/** Reads the cleanup's settings from the environment. */
export function cleanupSettings(
  env: Record<string, string | undefined> = process.env,
): CleanupSettings {
  const warnings: string[] = [];
  const flag = (name: string): boolean => {
    const value = env[name]?.trim().toLowerCase();
    if (!value) return false;
    if (['true', '1', 'yes', 'on'].includes(value)) return true;
    if (!['false', '0', 'no', 'off'].includes(value)) {
      warnings.push(`${name}: "${value}" is not true or false; off`);
    }
    return false;
  };
  const number = (name: string, fallback: number, min: number, max: number) => {
    const value = env[name]?.trim();
    if (!value) return fallback;
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed >= min && parsed <= max) {
      return parsed;
    }
    warnings.push(`${name}: "${value}" is not ${min} to ${max}; ${fallback}`);
    return fallback;
  };
  const method = env.INSTAGRAM_CLEANUP_METHOD?.trim().toLowerCase();
  if (method && method !== 'manual' && method !== 'api') {
    warnings.push(
      `INSTAGRAM_CLEANUP_METHOD: "${method}" is not manual or api; manual`,
    );
  }
  return {
    enabled: flag('INSTAGRAM_CLEANUP_ENABLED'),
    method: method === 'api' ? 'api' : 'manual',
    intervalMinutes: number(
      'INSTAGRAM_CLEANUP_INTERVAL_MINUTES',
      DEFAULT_CLEANUP_INTERVAL_MINUTES,
      5,
      1440,
    ),
    maxPerRun: number(
      'INSTAGRAM_CLEANUP_MAX_PER_RUN',
      DEFAULT_CLEANUP_MAX_PER_RUN,
      1,
      10,
    ),
    maxAttempts: number(
      'INSTAGRAM_CLEANUP_MAX_ATTEMPTS',
      DEFAULT_CLEANUP_MAX_ATTEMPTS,
      1,
      10,
    ),
    warnings,
  };
}

/** How long a deletion that failed its `attempt`th try (1, 2, …) waits. */
export function retryMinutes(attempt: number): number {
  return Math.min(
    FIRST_RETRY_MINUTES * 2 ** Math.max(0, attempt - 1),
    MAX_RETRY_MINUTES,
  );
}

/** What a failed deletion means for the post, and for the run. */
export type DeletionFailure =
  /** Try again later: a rate limit, a server error, no answer. */
  | { action: 'retry'; why: string }
  /** A person looks at it: Instagram refused this post. */
  | { action: 'manual'; why: string }
  /** The token can't delete anything: this post, and the run, stop. */
  | { action: 'stop'; why: string };

/**
 * Classifies a deletion's error. A post Instagram says doesn't exist goes
 * on the manual list rather than counting as removed: the same error comes
 * for a post the token may not read.
 */
export function deletionFailure(error: unknown): DeletionFailure {
  if (!(error instanceof InstagramApiError)) {
    return { action: 'retry', why: String(error) };
  }
  const { code, subcode } = error;
  if (
    (code !== undefined && TOKEN_CODES.has(code)) ||
    (subcode !== undefined && TOKEN_SUBCODES.has(subcode))
  ) {
    return {
      action: 'stop',
      why: 'the delete token is expired or lacks a permission: make a new INSTAGRAM_DELETE_ACCESS_TOKEN',
    };
  }
  if (code !== undefined && RATE_LIMIT_CODES.has(code)) {
    return { action: 'retry', why: 'a rate limit' };
  }
  if (subcode === UNSUPPORTED_SUBCODE) {
    return {
      action: 'manual',
      why: "Instagram can't delete this kind of media",
    };
  }
  if (code === 100) {
    return {
      action: 'manual',
      why: "Instagram says the post doesn't exist or can't be loaded: it may be gone already",
    };
  }
  return error.refused
    ? { action: 'manual', why: 'Instagram refused the deletion' }
    : { action: 'retry', why: 'no clear answer' };
}

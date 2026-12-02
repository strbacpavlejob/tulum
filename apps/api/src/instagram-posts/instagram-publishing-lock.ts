import { RedisService } from '../redis/redis.service';

/*
 * One run publishes at a time: the daily stories, the New Year campaign's
 * stories and its carousels, scheduled or not, so that the campaign's runs
 * read and add to its history one after another. The weekly posts don't show
 * the campaign's events and go out without it. If the process dies, the
 * lock runs out.
 */
const LOCK_KEY = 'instagram-stories:lock';
const LOCK_TTL_SECONDS = 20 * 60;

/**
 * Runs work while holding the lock: 'busy' when another run holds it,
 * 'unavailable' when Redis didn't answer, so nothing ran.
 */
export async function withPublishingLock<T>(
  redisService: RedisService,
  holder: string,
  now: Date,
  work: () => Promise<T>,
): Promise<T | 'busy' | 'unavailable'> {
  const locked = await redisService.setIfAbsent(
    LOCK_KEY,
    { slot: holder, at: now.toISOString() },
    LOCK_TTL_SECONDS,
  );
  if (locked === null) return 'unavailable';
  if (!locked) return 'busy';
  try {
    return await work();
  } finally {
    await redisService.del(LOCK_KEY);
  }
}

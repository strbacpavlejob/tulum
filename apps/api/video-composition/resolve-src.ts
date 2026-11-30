import { staticFile } from 'remotion';

/** A prop's src: a path in public/ goes through staticFile, a URL stays. */
export function resolveSrc(src: string): string {
  return /^(https?:|data:|blob:|\/)/.test(src) ? src : staticFile(src);
}

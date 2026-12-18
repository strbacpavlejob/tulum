/**
 * Whether venue capacity is off (the Disable Capacity flag). While it is, the
 * app leaves capacity out (the cards' going line, the filters' capacity
 * slider, the spots left on event details and in the guest list) and a full
 * event still takes guests. It stays on until CAPACITY_DISABLED=false (or 0)
 * is set on the API, planned for when the app has 1,000 users; the API reads
 * it again for every request, and the app at launch (GET /config).
 */
export function capacityDisabled(): boolean {
  const value = process.env.CAPACITY_DISABLED?.trim().toLowerCase();
  return value !== 'false' && value !== '0';
}

/**
 * Whether an event has no spots left: as many guests going as its venue's
 * capacity, or more. A venue without a capacity never fills.
 */
export function isEventFull(
  goingCount: number,
  capacity: number | null | undefined,
): boolean {
  return typeof capacity === 'number' && capacity > 0 && goingCount >= capacity;
}

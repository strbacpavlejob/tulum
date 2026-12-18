import useStore from "@/store/use-store";

/**
 * The store's capacityDisabled: the API's Disable Capacity flag. A hook of
 * its own so callers get a boolean, since useStore's selectors are untyped.
 */
export function useCapacityDisabled(): boolean {
  return useStore((s: { capacityDisabled: boolean }) => s.capacityDisabled);
}

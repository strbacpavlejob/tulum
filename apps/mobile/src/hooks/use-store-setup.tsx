import { fetchAppConfig } from "@/lib/api";
import { clearSignedOutLanguage } from "@/lib/signed-out-language";
import useStore from "@/store/use-store";
import { useAuth } from "@clerk/expo";
import { useEffect, useState } from "react";

const useStoreSetup = () => {
  const { loadEvents, setCapacityDisabled, setGuestMode } = useStore();
  const [isLoadingStore, setIsLoadingStore] = useState(true);
  const { userId, getToken } = useAuth();

  // A guest who signs in is no longer looking around without an account, so
  // signing out later opens the welcome screen (lib/guest-mode), and their
  // language now comes from their settings (lib/signed-out-language).
  useEffect(() => {
    if (!userId) return;
    setGuestMode(false);
    clearSignedOutLanguage();
  }, [userId, setGuestMode]);

  useEffect(() => {
    const setupStore = async () => {
      // Load events and settings but NOT user — auth flow handles login
      const token = await getToken();
      // The city's feed, again at sign-in. When a newer load (a venue
      // sticker's month, say) answered first, the store keeps that one.
      await loadEvents({ token: token ?? undefined });

      setIsLoadingStore(false);
    };

    setupStore();
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The API's settings, once a launch. Without an answer capacity stays off,
  // as it is until the API turns it on.
  useEffect(() => {
    fetchAppConfig()
      .then((config) => setCapacityDisabled(config.capacityDisabled))
      .catch(() => {});
  }, [setCapacityDisabled]);

  return { isLoadingStore };
};

export default useStoreSetup;

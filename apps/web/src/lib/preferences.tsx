import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';

import { api } from './api';
import { useAuthUser } from './auth';
import { isLanguage, useI18n } from './i18n';

export type PlaybackQuality = 'original' | '320' | '192' | '128';

export const PLAYBACK_QUALITY_VALUES: PlaybackQuality[] = ['original', '320', '192', '128'];

export type ReplayGainMode = 'off' | 'track' | 'album';

export const REPLAY_GAIN_VALUES: ReplayGainMode[] = ['off', 'track', 'album'];

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_BAND_COUNT = EQ_FREQUENCIES.length;

export const DEFAULT_EQ_BANDS: number[] = EQ_FREQUENCIES.map(() => 0);

export interface PreferencesMap {
  [key: string]: unknown;
}

interface PreferencesContextValue {
  preferences: PreferencesMap;
  isLoading: boolean;
  error: unknown;
  setPreference: (key: string, value: unknown) => void;
  isSaving: boolean;
  saveError: unknown;
  refetch: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function normalizePreferences(raw: Record<string, unknown> | undefined): PreferencesMap {
  return raw ?? {};
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const { setLanguage } = useI18n();
  const queryKey = useMemo(() => ['user', user.id, 'preferences'] as const, [user.id]);

  const query = useQuery({
    queryKey,
    queryFn: async () => normalizePreferences((await api.preferences()).preferences),
    staleTime: 60_000,
  });

  useEffect(() => {
    const preferred = query.data?.['ui.language'];
    if (isLanguage(preferred)) {
      setLanguage(preferred);
    }
  }, [query.data, setLanguage]);

  const mutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: unknown }) => api.putPreference(key, value),
    onMutate: async ({ key, value }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<PreferencesMap>(queryKey);
      queryClient.setQueryData<PreferencesMap>(queryKey, (current) => ({
        ...normalizePreferences(current),
        [key]: value,
      }));
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const setPreference = useCallback(
    (key: string, value: unknown) => {
      mutation.mutate({ key, value });
    },
    [mutation],
  );

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences: query.data ?? {},
      isLoading: query.isLoading,
      error: query.error,
      setPreference,
      isSaving: mutation.isPending,
      saveError: mutation.error,
      refetch: () => {
        void query.refetch();
      },
    }),
    [query.data, query.isLoading, query.error, query.refetch, setPreference, mutation.isPending, mutation.error],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error('usePreferences must be used within PreferencesProvider');
  }
  return context;
}

export function readPlaybackQuality(preferences: PreferencesMap): PlaybackQuality {
  const value = preferences['playback.quality'];
  return typeof value === 'string' && (PLAYBACK_QUALITY_VALUES as string[]).includes(value)
    ? (value as PlaybackQuality)
    : 'original';
}

export function readScrobbleEnabled(preferences: PreferencesMap): boolean {
  const value = preferences['playback.scrobble'];
  return typeof value === 'boolean' ? value : true;
}


export function readCrossfade(preferences: PreferencesMap): number {
  const value = preferences['playback.crossfade'];
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(12, value));
}

export function readReplayGainMode(preferences: PreferencesMap): ReplayGainMode {
  const value = preferences['playback.replayGain'];
  return typeof value === 'string' && (REPLAY_GAIN_VALUES as string[]).includes(value)
    ? (value as ReplayGainMode)
    : 'track';
}

export function readEqEnabled(preferences: PreferencesMap): boolean {
  return preferences['playback.eq.enabled'] === true;
}

export function readEqBands(preferences: PreferencesMap): number[] {
  const value = preferences['playback.eq.bands'];
  if (!Array.isArray(value) || value.length !== EQ_BAND_COUNT) {
    return [...DEFAULT_EQ_BANDS];
  }
  return value.map((item) => {
    if (typeof item !== 'number' || !Number.isFinite(item)) return 0;
    return Math.max(-12, Math.min(12, item));
  });
}

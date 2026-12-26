import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  fetchTrackBlob,
  flushQueuedMutations,
} from './api';
import type { Track } from './api';
import { useAuthUser } from './auth';
import {
  OFFLINE_EVENT,
  QUEUE_EVENT,
  countOfflineMutations,
  deleteDownload,
  listDownloads,
  saveDownload,
} from './offline';
import type { DownloadedTrack } from './offline';

interface OfflineContextValue {
  online: boolean;
  pendingMutations: number;
  syncing: boolean;
  downloads: DownloadedTrack[];
  downloadsLoading: boolean;
  downloadingIds: Set<string>;
  downloadIds: Set<string>;
  totalDownloadBytes: number;
  downloadError: string | null;
  downloadTrack: (track: Track) => Promise<void>;
  downloadTracks: (tracks: Track[]) => Promise<void>;
  removeDownload: (trackId: string) => Promise<void>;
  syncNow: () => Promise<number>;
  refreshDownloads: () => Promise<void>;
}

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: { children: ReactNode }) {
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [pendingMutations, setPendingMutations] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [downloads, setDownloads] = useState<DownloadedTrack[]>([]);
  const [downloadsLoading, setDownloadsLoading] = useState(true);
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(new Set());
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const downloadingRef = useRef<Set<string>>(new Set());
  const flushingRef = useRef(false);

  const refreshPending = useCallback(async () => {
    const count = await countOfflineMutations(user.id);
    setPendingMutations(count);
    return count;
  }, [user.id]);

  const refreshDownloads = useCallback(async () => {
    setDownloadsLoading(true);
    try {
      setDownloads(await listDownloads(user.id));
    } finally {
      setDownloadsLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    setDownloads([]);
    setDownloadingIds(new Set());
    downloadingRef.current = new Set();
    void refreshDownloads();
    void refreshPending();
  }, [refreshDownloads, refreshPending, user.id]);

  const syncNow = useCallback(async (): Promise<number> => {
    if (flushingRef.current) return 0;
    flushingRef.current = true;
    setSyncing(true);
    try {
      const flushed = await flushQueuedMutations();
      await refreshPending();
      if (flushed > 0) {
        void queryClient.invalidateQueries({
          predicate: (query) => {
            const key = query.queryKey;
            return key[0] === 'user' && (key[2] === 'favorites' || key[2] === 'ratings');
          },
        });
      }
      return flushed;
    } finally {
      flushingRef.current = false;
      setSyncing(false);
    }
  }, [queryClient, refreshPending]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void syncNow();
    };
    const onOffline = () => setOnline(false);
    const onOfflineEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ offline?: boolean }>).detail;
      if (typeof detail?.offline === 'boolean') setOnline(!detail.offline);
    };
    const onQueue = () => {
      void refreshPending();
    };
    const onFlushed = () => {
      void refreshPending();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(OFFLINE_EVENT, onOfflineEvent);
    window.addEventListener(QUEUE_EVENT, onQueue);
    window.addEventListener('7mi:mutations-flushed', onFlushed);
    const timer = window.setInterval(() => {
      if (navigator.onLine) void syncNow();
    }, 20_000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(OFFLINE_EVENT, onOfflineEvent);
      window.removeEventListener(QUEUE_EVENT, onQueue);
      window.removeEventListener('7mi:mutations-flushed', onFlushed);
      window.clearInterval(timer);
    };
  }, [refreshPending, syncNow]);

  const downloadTrack = useCallback(
    async (track: Track) => {
      if (downloadingRef.current.has(track.id)) return;
      downloadingRef.current.add(track.id);
      setDownloadingIds(new Set(downloadingRef.current));
      try {
        const blob = await fetchTrackBlob(track.id);
        const meta = await saveDownload(user.id, track, blob);
        setDownloads((previous) => [meta, ...previous.filter((item) => item.track.id !== track.id)]);
        setDownloadError(null);
      } catch (error) {
        setDownloadError(error instanceof Error ? error.message : 'Download failed');
      } finally {
        downloadingRef.current.delete(track.id);
        setDownloadingIds(new Set(downloadingRef.current));
      }
    },
    [user.id],
  );

  const downloadTracks = useCallback(
    async (tracks: Track[]) => {
      for (const track of tracks) {
        await downloadTrack(track);
      }
    },
    [downloadTrack],
  );

  const removeDownload = useCallback(
    async (trackId: string) => {
      await deleteDownload(user.id, trackId);
      setDownloads((previous) => previous.filter((item) => item.track.id !== trackId));
    },
    [user.id],
  );

  const downloadIds = useMemo(
    () => new Set(downloads.map((item) => item.track.id)),
    [downloads],
  );
  const totalDownloadBytes = useMemo(
    () => downloads.reduce((sum, item) => sum + item.size, 0),
    [downloads],
  );

  const value = useMemo<OfflineContextValue>(
    () => ({
      online,
      pendingMutations,
      syncing,
      downloads,
      downloadsLoading,
      downloadingIds,
      downloadIds,
      totalDownloadBytes,
      downloadError,
      downloadTrack,
      downloadTracks,
      removeDownload,
      syncNow,
      refreshDownloads,
    }),
    [
      online,
      pendingMutations,
      syncing,
      downloads,
      downloadsLoading,
      downloadingIds,
      downloadIds,
      totalDownloadBytes,
      downloadError,
      downloadTrack,
      downloadTracks,
      removeDownload,
      syncNow,
      refreshDownloads,
    ],
  );

  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

export function useOffline(): OfflineContextValue {
  const context = useContext(OfflineContext);
  if (!context) {
    throw new Error('useOffline must be used within OfflineProvider');
  }
  return context;
}

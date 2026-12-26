import { useQuery } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Download,
  Library,
  Mic2,
  Music2,
  RefreshCw,
  Search,
  Tags,
} from 'lucide-react';
import { useState } from 'react';

import { AlbumGrid } from '../components/AlbumCard';
import { ArtistCard } from '../components/ArtistCard';
import { DownloadsTab } from '../components/DownloadsTab';
import { EmptyBlock, ErrorBlock, LoadingBlock, PageHeader } from '../components/Feedback';
import { inputClass, selectClass } from '../components/Form';
import { api } from '../lib/api';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useRouter } from '../lib/router';

type LibraryTab = 'albums' | 'artists' | 'genres' | 'downloads';

const ALBUM_TYPES = [
  { value: 'newest', labelKey: 'library.sort.newest' },
  { value: 'frequent', labelKey: 'library.sort.frequent' },
  { value: 'alphabeticalByName', labelKey: 'library.sort.albumAZ' },
  { value: 'alphabeticalByArtist', labelKey: 'library.sort.artist' },
  { value: 'random', labelKey: 'library.sort.random' },
] as const;

const PAGE_SIZE = 24;

function AlbumsTab() {
  const { t } = useI18n();
  const [type, setType] = useState('newest');
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: ['library', 'albums', type, page],
    queryFn: () => api.albums(type, PAGE_SIZE, page * PAGE_SIZE),
    staleTime: 30_000,
  });

  const albums = query.data?.albums ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-xs text-muted">
          {t('library.sortBy')}
          <select
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              setPage(0);
            }}
            className={`${selectClass} w-auto min-w-44 py-2`}
          >
            {ALBUM_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-50"
        >
          <RefreshCw className={cn('size-3.5', query.isFetching && 'animate-spin')} />
          {t('common.refresh')}
        </button>
      </div>

      {query.isLoading ? (
        <LoadingBlock label={t('library.loadingAlbums')} />
      ) : query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : albums.length === 0 ? (
        <EmptyBlock
          title={t('library.noAlbumsTitle')}
          description={t('library.noAlbumsDescription')}
          icon={<Disc3 className="size-5" />}
        />
      ) : (
        <>
          <AlbumGrid albums={albums} />
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((value) => Math.max(0, value - 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text transition-colors hover:border-border-strong disabled:opacity-40"
            >
              <ChevronLeft className="size-4" /> {t('common.previous')}
            </button>
            <span className="font-mono text-[11px] text-faint">
              {t('library.page', { page: page + 1, count: albums.length })}
            </span>
            <button
              type="button"
              disabled={albums.length < PAGE_SIZE}
              onClick={() => setPage((value) => value + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text transition-colors hover:border-border-strong disabled:opacity-40"
            >
              {t('common.next')} <ChevronRight className="size-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ArtistsTab() {
  const { t } = useI18n();
  const [filter, setFilter] = useState('');
  const query = useQuery({
    queryKey: ['library', 'artists'],
    queryFn: api.artists,
    staleTime: 60_000,
  });

  const artists = (query.data?.artists ?? []).filter((artist) =>
    artist.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  if (query.isLoading) return <LoadingBlock label={t('library.loadingArtists')} />;
  if (query.isError) {
    return <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-5">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder={t('library.filterArtists')}
          className={`${inputClass} py-2 pl-9`}
        />
      </div>

      {artists.length === 0 ? (
        <EmptyBlock
          title={filter.trim() ? t('library.noArtistMatch') : t('library.noArtists')}
          description={t('library.artistsEmptyDescription')}
          icon={<Mic2 className="size-5" />}
        />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {artists.map((artist) => (
            <ArtistCard key={artist.id} artist={artist} />
          ))}
        </div>
      )}
    </div>
  );
}

function GenresTab() {
  const { t } = useI18n();
  const [filter, setFilter] = useState('');
  const query = useQuery({
    queryKey: ['library', 'genres'],
    queryFn: api.genres,
    staleTime: 60_000,
  });

  const genres = (query.data?.genres ?? []).filter((genre) =>
    genre.value.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  if (query.isLoading) return <LoadingBlock label={t('library.loadingGenres')} />;
  if (query.isError) {
    return <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-5">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder={t('library.filterGenres')}
          className={`${inputClass} py-2 pl-9`}
        />
      </div>

      {genres.length === 0 ? (
        <EmptyBlock
          title={filter.trim() ? t('library.noGenreMatch') : t('library.noGenres')}
          description={t('library.genresEmptyDescription')}
          icon={<Tags className="size-5" />}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {genres.map((genre) => (
            <div
              key={genre.value}
              className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3.5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-accent/20 bg-accent/10 font-mono text-sm font-semibold text-accent">
                  {genre.value.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text">{genre.value}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-faint">
                    {t(
                      (genre.song_count ?? 0) === 1
                        ? 'library.genreTrackCount.other'
                        : 'library.genreTrackCount.one',
                      { count: genre.song_count ?? 0 },
                    )}
                    {genre.album_count !== null && genre.album_count !== undefined
                      ? ` · ${t(
                          genre.album_count === 1
                            ? 'library.genreAlbumCount.other'
                            : 'library.genreAlbumCount.one',
                          { count: genre.album_count },
                        )}`
                      : ''}
                  </p>
                </div>
              </div>
              <Music2 className="size-4 shrink-0 text-faint" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function LibraryScreen() {
  const { t } = useI18n();
  const { search } = useRouter();
  const requestedTab = new URLSearchParams(search).get('tab');
  const initialTab: LibraryTab =
    requestedTab === 'downloads' ||
    requestedTab === 'artists' ||
    requestedTab === 'genres'
      ? requestedTab
      : 'albums';
  const [tab, setTab] = useState<LibraryTab>(initialTab);

  const tabs: Array<{ id: LibraryTab; label: string; icon: typeof Disc3 }> = [
    { id: 'albums', label: t('common.albums'), icon: Disc3 },
    { id: 'artists', label: t('common.artists'), icon: Mic2 },
    { id: 'genres', label: 'Genres', icon: Tags },
    { id: 'downloads', label: t('downloads.tab'), icon: Download },
  ];

  return (
    <div>
      <PageHeader
        eyebrow={t('library.eyebrow')}
        title={t('library.title')}
        subtitle={t('library.subtitle')}
        actions={
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
            <Library className="size-3.5 text-accent" /> {t('library.sharedCatalog')}
          </span>
        }
      />

      <div className="mb-5 flex flex-wrap gap-1.5 rounded-2xl border border-border bg-surface p-1.5">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors sm:flex-none',
              tab === id
                ? 'bg-surface-3 text-text ring-1 ring-border-strong'
                : 'text-muted hover:bg-surface-2 hover:text-text',
            )}
          >
            <Icon className={cn('size-4', tab === id ? 'text-accent' : 'text-faint')} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'albums' ? <AlbumsTab /> : null}
      {tab === 'artists' ? <ArtistsTab /> : null}
      {tab === 'genres' ? <GenresTab /> : null}
      {tab === 'downloads' ? <DownloadsTab /> : null}
    </div>
  );
}

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Disc3, Loader2, Mic2, Music2, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { AlbumCard } from '../components/AlbumCard';
import { ArtistCard } from '../components/ArtistCard';
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback';
import { inputClass, primaryButtonClass } from '../components/Form';
import { TrackList } from '../components/TrackList';
import { api } from '../lib/api';
import type { Album, Artist, SearchItem, Track } from '../lib/api';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useRouter } from '../lib/router';

type ResultFilter = 'all' | 'artist' | 'album' | 'track';

function toTrack(item: SearchItem): Track {
  return {
    id: item.id,
    title: item.title,
    artist: item.artist,
    artist_id: null,
    album: item.album ?? null,
    album_id: null,
    album_artist: item.artist,
    track_number: null,
    disc_number: null,
    year: item.year,
    genre: item.genre ?? null,
    duration: item.duration ?? null,
    bit_rate: null,
    size: null,
    content_type: null,
    suffix: item.format ?? null,
    cover_art: null,
    artwork_url: item.artwork_url,
    play_count: null,
  };
}

function toAlbum(item: SearchItem): Album {
  return {
    id: item.id,
    name: item.title,
    artist: item.artist,
    artist_id: null,
    cover_art: null,
    artwork_url: item.artwork_url,
    song_count: null,
    duration: null,
    year: item.year,
    genre: item.genre ?? null,
    play_count: null,
    created: null,
  };
}

function toArtist(item: SearchItem): Artist {
  return {
    id: item.id,
    name: item.title,
    cover_art: null,
    artwork_url: item.artwork_url,
    image_url: null,
    album_count: null,
  };
}

export function SearchScreen() {
  const { language, t } = useI18n();
  const { navigate, search } = useRouter();
  const q = new URLSearchParams(search).get('q') ?? '';
  const [term, setTerm] = useState(q);
  const [filter, setFilter] = useState<ResultFilter>('all');

  useEffect(() => {
    setTerm(q);
    setFilter('all');
  }, [q]);

  const query = useQuery({
    queryKey: ['search', q],
    queryFn: () => api.search(q),
    enabled: q.trim().length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = term.trim();
    navigate(value ? `/search?q=${encodeURIComponent(value)}` : '/search');
  };

  const toggleFilter = (token: string) => {
    const tokens = term.trim().split(/\s+/).filter(Boolean);
    const nextTokens = tokens.includes(token)
      ? tokens.filter((item) => item !== token)
      : [...tokens, token];
    const next = nextTokens.join(' ');
    setTerm(next);
    navigate(next ? `/search?q=${encodeURIComponent(next)}` : '/search');
  };

  const activeTokens = new Set(term.trim().split(/\s+/).filter(Boolean));
  const quickFilters = ['is:liked', 'format:flac', 'kind:track', 'kind:album', 'kind:artist'];

  const local = query.data?.local ?? [];
  const artists = local.filter((item) => item.kind === 'artist');
  const albums = local.filter((item) => item.kind === 'album');
  const tracks = local.filter((item) => item.kind === 'track');

  const tabs: Array<{ id: ResultFilter; label: string; count: number }> = [
    { id: 'all', label: t('common.all'), count: local.length },
    { id: 'artist', label: t('common.artists'), count: artists.length },
    { id: 'album', label: t('common.albums'), count: albums.length },
    { id: 'track', label: t('common.tracks'), count: tracks.length },
  ];

  const showArtists = filter === 'all' || filter === 'artist';
  const showAlbums = filter === 'all' || filter === 'album';
  const showTracks = filter === 'all' || filter === 'track';

  return (
    <div>
      <div className="mb-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">{t('search.eyebrow')}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-text md:text-3xl">
          {t('search.title')}
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-muted">
          {t('search.subtitle')}
        </p>
      </div>

      <form onSubmit={submit} className="mb-6 flex flex-col gap-2 sm:flex-row" role="search">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" />
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder={t('search.placeholder')}
            aria-label={t('search.aria')}
            autoFocus
            className={`${inputClass} py-3 pl-10 text-base`}
          />
        </div>
        <button type="submit" className={primaryButtonClass}>
          {query.isFetching && q ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Search className="size-4" />
          )}
          {t('search.submit')}
        </button>
      </form>

      <div className="mb-5 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
          <SlidersHorizontal className="size-3.5" />
          {t('search.filtersHint')}
        </span>
        {quickFilters.map((token) => (
          <button
            key={token}
            type="button"
            onClick={() => toggleFilter(token)}
            aria-pressed={activeTokens.has(token)}
            className={cn(
              'rounded-full border px-2.5 py-1 font-mono text-[10px] transition-colors',
              activeTokens.has(token)
                ? 'border-accent/50 bg-accent/15 text-accent'
                : 'border-border bg-surface text-muted hover:border-border-strong hover:text-text',
            )}
          >
            {token}
          </button>
        ))}
        <span className="hidden text-[10px] text-faint lg:inline">
          {t('search.filtersSyntax')}
        </span>
      </div>

      {!q.trim() ? (
        <EmptyBlock
          title={t('search.emptyTitle')}
          description={t('search.emptyDescription')}
          icon={<Search className="size-5" />}
        />
      ) : query.isLoading && !query.data ? (
        <LoadingBlock label={t('search.searching', { query: q })} />
      ) : query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted">
                {t(local.length === 1 ? 'search.results.other' : 'search.results.one', {
                  count: local.length,
                })}{' '}
                <span className="font-medium text-text">
                  {language === 'fr'
                    ? `« ${query.data?.query || q} »`
                    : `“${query.data?.query || q}”`}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                    filter === tab.id
                      ? 'bg-surface-3 text-text ring-1 ring-border-strong'
                      : 'text-muted hover:text-text',
                  )}
                >
                  {tab.label}
                  <span className="font-mono text-[10px] text-faint">{tab.count}</span>
                </button>
              ))}
            </div>
          </div>

          {local.length === 0 ? (
            <EmptyBlock
              title={t('search.noResultsTitle')}
              description={t('search.noResultsDescription')}
              icon={<Music2 className="size-5" />}
            />
          ) : null}

          {showArtists && artists.length > 0 ? (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Mic2 className="size-4 text-accent" /> {t('common.artists')}
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {artists.map((item) => (
                  <ArtistCard key={item.id} artist={toArtist(item)} />
                ))}
              </div>
            </section>
          ) : null}

          {showAlbums && albums.length > 0 ? (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Disc3 className="size-4 text-accent" /> {t('common.albums')}
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {albums.map((item) => (
                  <AlbumCard key={item.id} album={toAlbum(item)} />
                ))}
              </div>
            </section>
          ) : null}

          {showTracks && tracks.length > 0 ? (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Music2 className="size-4 text-accent" /> {t('common.tracks')}
              </h2>
              <TrackList tracks={tracks.map(toTrack)} />
            </section>
          ) : null}

          {filter !== 'all' && local.length > 0 && local.filter((item) => item.kind === filter).length === 0 ? (
            <EmptyBlock
              title={t('search.categoryEmptyTitle')}
              description={t('search.categoryEmptyDescription')}
            />
          ) : null}
        </div>
      )}

      {q.trim() ? (
        <section className="mt-8 rounded-2xl border border-dashed border-border-strong bg-surface/60 p-4">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-cyan/20 bg-cyan/8 text-cyan">
              <Sparkles className="size-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-text">{t('search.remoteTitle')}</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {query.data?.remote.length
                  ? t(
                      query.data.remote.length === 1 ? 'search.remoteFound.other' : 'search.remoteFound.one',
                      { count: query.data.remote.length },
                    )
                  : t('search.remoteNotConnected')}
              </p>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}

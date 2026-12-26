import { useState } from 'react';
import type { ReactNode } from 'react';

import type { Album, FollowedRelease, HomeResponse, Mix, Playlist } from '../../../../lib/api';
import { api } from '../../../../lib/api';
import { useI18n } from '../../../../lib/i18n';
import { usePlayer } from '../../../../lib/player';
import { useRouter } from '../../../../lib/router';
import { Artwork, LikedArtwork, PlayButton } from './Artwork';

type Filter = 'all' | 'mixes' | 'albums';

function Shelf({
  eyebrow,
  title,
  showAll,
  children,
}: {
  eyebrow?: string;
  title: string;
  showAll?: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <section className="main-shelf-shelf" aria-label={title}>
      <header className="p7-shelf-head">
        <div>
          {eyebrow ? <p>{eyebrow}</p> : null}
          <h2>{title}</h2>
        </div>
        {showAll ? (
          <button type="button" onClick={showAll}>
            {t('home.viewAll')}
          </button>
        ) : null}
      </header>
      <div className="p7-shelf-row">{children}</div>
    </section>
  );
}

function Card({
  title,
  detail,
  artwork,
  onOpen,
  onPlay,
}: {
  title: string;
  detail: string;
  artwork: ReactNode;
  onOpen: () => void;
  onPlay: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="main-card-card" data-encore-id="card">
      <button type="button" className="p7-card-open" onClick={onOpen} title={title}>
        {artwork}
        <span className="p7-card-title">{title}</span>
        <span className="p7-card-detail">{detail}</span>
      </button>
      <div className="main-card-PlayButtonContainer">
        <PlayButton label={t('trackList.playAria', { title })} onClick={onPlay} />
      </div>
    </div>
  );
}

export function PioneerHome({
  displayName,
  home,
  mixes,
  releases,
  playlists,
  children,
}: {
  displayName: string;
  home: HomeResponse | undefined;
  mixes: Mix[];
  releases: FollowedRelease[];
  playlists: Playlist[];
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const { navigate } = useRouter();
  const { playQueue, currentTrack, isPlaying } = usePlayer();
  const [filter, setFilter] = useState<Filter>('all');

  const openAlbum = (id: string) => navigate(`/albums/${encodeURIComponent(id)}`);
  const playAlbum = (id: string) => {
    void api
      .album(id)
      .then(({ tracks }) => playQueue(tracks, 0))
      .catch(() => openAlbum(id));
  };
  const albumCard = (album: Album) => (
    <Card
      key={album.id}
      title={album.name}
      detail={album.artist ?? t('common.unknownArtist')}
      artwork={<Artwork url={album.artwork_url} />}
      onOpen={() => openAlbum(album.id)}
      onPlay={() => playAlbum(album.id)}
    />
  );

  const recent = home?.recently_added ?? [];
  const shortcuts: Array<{ key: string; title: string; art: ReactNode; active: boolean; open: () => void }> = [
    {
      key: 'liked',
      title: t('pioneer.likedSongs'),
      art: <LikedArtwork />,
      active: false,
      open: () => navigate('/favorites'),
    },
    ...playlists.slice(0, 3).map((playlist) => ({
      key: playlist.id,
      title: playlist.name,
      art: <Artwork url={null} />,
      active: false,
      open: () => navigate(`/playlists/${encodeURIComponent(playlist.id)}`),
    })),
    ...[...(home?.frequent ?? []), ...recent]
      .filter((album, index, all) => all.findIndex((item) => item.id === album.id) === index)
      .map((album) => ({
        key: album.id,
        title: album.name,
        art: <Artwork url={album.artwork_url} />,
        active: isPlaying && currentTrack?.album_id === album.id,
        open: () => openAlbum(album.id),
      })),
  ].slice(0, 8);

  const chips: Array<[Filter, string]> = [
    ['all', t('common.all')],
    ['mixes', t('pioneer.mixes')],
    ['albums', t('common.albums')],
  ];

  return (
    <section data-testid="home-page">
      <div className="main-home-filterChipsSection">
        <div className="main-home-filterChipsContainer">
          {chips.map(([value, label]) => (
            <button
              key={value}
              type="button"
              data-encore-id="chip"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              <span className="e-101040-legacy-chip__inner">{label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="main-home-content">
        {children}
        {filter === 'all' ? (
          <div className="view-homeShortcutsGrid-shortcuts">
            <div className="p7-shortcuts">
              {shortcuts.map((shortcut) => (
                <button
                  key={shortcut.key}
                  type="button"
                  className="view-homeShortcutsGrid-shortcut"
                  title={shortcut.title}
                  onClick={shortcut.open}
                >
                  {shortcut.art}
                  <span className="p7-shortcut-title">{shortcut.title}</span>
                  {shortcut.active ? (
                    <span className="p7-bars" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {filter !== 'albums' && mixes.length > 0 ? (
          <Shelf eyebrow={t('pioneer.madeFor')} title={displayName}>
            {mixes.map((mix) => (
              <Card
                key={mix.id}
                title={mix.title}
                detail={mix.description}
                artwork={<Artwork url={mix.tracks.find((track) => track.artwork_url)?.artwork_url} />}
                onOpen={() => playQueue(mix.tracks)}
                onPlay={() => playQueue(mix.tracks)}
              />
            ))}
          </Shelf>
        ) : null}

        {filter !== 'mixes' && recent.length > 0 ? (
          <Shelf title={t('home.newReleases')} showAll={() => navigate('/library')}>
            {recent.map(albumCard)}
          </Shelf>
        ) : null}

        {filter !== 'mixes' && home && home.frequent.length > 0 ? (
          <Shelf title={t('home.playedOften')} showAll={() => navigate('/library')}>
            {home.frequent.map(albumCard)}
          </Shelf>
        ) : null}

        {filter === 'all' && home && home.recently_played.length > 0 ? (
          <Shelf title={t('home.recentlyPlayed')}>
            {home.recently_played.map((track, index) => (
              <Card
                key={`${track.id}-${index}`}
                title={track.title}
                detail={track.artist ?? t('common.unknownArtist')}
                artwork={<Artwork url={track.artwork_url} />}
                onOpen={() => (track.album_id ? openAlbum(track.album_id) : playQueue([track]))}
                onPlay={() => playQueue(home.recently_played, index)}
              />
            ))}
          </Shelf>
        ) : null}

        {filter !== 'mixes' && releases.some((release) => release.available && release.album_id) ? (
          <Shelf title={t('home.followedReleases')}>
            {releases
              .filter((release) => release.available && release.album_id)
              .map((release) => (
                <Card
                  key={release.id}
                  title={release.title}
                  detail={release.artist_name}
                  artwork={<Artwork url={release.artwork_url} />}
                  onOpen={() => openAlbum(release.album_id as string)}
                  onPlay={() => playAlbum(release.album_id as string)}
                />
              ))}
          </Shelf>
        ) : null}
      </div>
    </section>
  );
}

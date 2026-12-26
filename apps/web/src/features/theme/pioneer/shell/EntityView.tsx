import type { ReactNode } from 'react';

import { FavoriteButton } from '../../../../components/FavoriteButton';
import { useI18n } from '../../../../lib/i18n';
import { usePlayer } from '../../../../lib/player';
import type { Track } from '../../../../lib/api';
import { PlayButton } from './Artwork';

/** En-tête et barre d'actions d'une page album, artiste ou playlist, selon la structure Spotify. */
export function EntityView({
  type,
  title,
  artwork,
  subtitle,
  tracks,
  favorite,
  actions,
  children,
}: {
  type: string;
  title: string;
  artwork: ReactNode;
  subtitle: ReactNode;
  tracks: Track[];
  favorite?: { kind: 'album' | 'artist'; id: string };
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const { playQueue, togglePlay, currentTrack, queue, isPlaying, shuffle, toggleShuffle } = usePlayer();
  const isCurrent =
    tracks.length > 0 &&
    tracks.some((track) => track.id === currentTrack?.id) &&
    queue.length === tracks.length;

  return (
    <div className="p7-entity">
      <div className="main-entityHeader-container main-entityHeader-containerNormal">
        <div className="main-entityHeader-imageContainer">{artwork}</div>
        <div className="p7-entity-text">
          <span className="p7-entity-type" data-encore-id="text">
            {type}
          </span>
          <h1 className="main-entityHeader-title" data-length={title.length > 34 ? 'long' : title.length > 20 ? 'medium' : 'short'}>
            {title}
          </h1>
          <div className="p7-entity-meta">{subtitle}</div>
        </div>
      </div>

      <div className="main-actionBar-ActionBar">
        <div className="main-actionBar-ActionBarRow">
          {tracks.length > 0 ? (
            <>
              <div className="main-actionBar-ActionBarPlayButtonContainer">
                <PlayButton
                  label={isCurrent && isPlaying ? t('player.pause') : t('player.play')}
                  playing={isCurrent && isPlaying}
                  onClick={() => (isCurrent ? togglePlay() : playQueue(tracks, 0))}
                />
              </div>
              <button
                type="button"
                className="p7-action"
                aria-pressed={shuffle}
                aria-label={t('album.shuffle')}
                title={t('album.shuffle')}
                onClick={toggleShuffle}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M13.151.922a.75.75 0 1 0-1.060 1.060L13.109 3H11.160a3.750 3.750 0 0 0-2.873 1.340l-6.173 7.356A2.250 2.250 0 0 1 .390 12.500H0V14h.391a3.750 3.750 0 0 0 2.873-1.340l6.173-7.356a2.250 2.250 0 0 1 1.724-.804h1.947l-1.017 1.018a.75.75 0 0 0 1.060 1.060L15.980 3.750zM.391 3.500H0V2h.391c1.109 0 2.160.490 2.873 1.340L4.890 5.277l-.979 1.167-1.796-2.140A2.250 2.250 0 0 0 .390 3.500z" />
                  <path d="m7.500 10.723.980-1.167.957 1.140a2.250 2.250 0 0 0 1.724.804h1.947l-1.017-1.018a.75.75 0 1 1 1.060-1.060l2.829 2.828-2.829 2.828a.75.75 0 1 1-1.060-1.060L13.109 13H11.160a3.750 3.750 0 0 1-2.873-1.340z" />
                </svg>
              </button>
            </>
          ) : null}
          {favorite ? <FavoriteButton kind={favorite.kind} id={favorite.id} className="p7-action" /> : null}
          {actions}
        </div>
      </div>

      <div className="p7-entity-body">{children}</div>
    </div>
  );
}

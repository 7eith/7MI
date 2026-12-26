import { ArrowDown, ArrowUp, Clock3, Play, Trash2 } from 'lucide-react';

import { AddToPlaylistButton } from '../../../../components/AddToPlaylistButton';
import { FavoriteButton } from '../../../../components/FavoriteButton';
import type { TrackListProps } from '../../../../components/TrackList';
import { formatDuration } from '../../../../lib/format';
import { useI18n } from '../../../../lib/i18n';
import { usePlayer } from '../../../../lib/player';

/** Liste de morceaux au format tableau de Spotify, que la feuille PioneerVFD habille. */
export function PioneerTrackList({ tracks, showAlbum = false, busy = false, onRemove, onMove }: TrackListProps) {
  const { t, locale } = useI18n();
  const { playQueue, currentTrack, isPlaying } = usePlayer();
  const numberFormat = new Intl.NumberFormat(locale);
  if (tracks.length === 0) return null;

  return (
    <div
      role="grid"
      aria-rowcount={tracks.length + 1}
      className="main-trackList-trackList main-trackList-indexable"
      data-album={showAlbum ? 'true' : 'false'}
    >
      <div className="main-trackList-trackListHeader">
        <div role="row" className="main-trackList-trackListHeaderRow main-trackList-trackListRowGrid">
          <span role="columnheader">#</span>
          <span role="columnheader">{t('pioneer.columnTitle')}</span>
          {showAlbum ? <span role="columnheader">{t('albumCard.album')}</span> : null}
          <span role="columnheader" className="p7-col-plays">
            {t('pioneer.columnPlays')}
          </span>
          <span role="columnheader" aria-label={t('pioneer.columnActions')} />
          <span role="columnheader" className="main-trackList-durationHeader" aria-label={t('pioneer.columnDuration')}>
            <Clock3 />
          </span>
        </div>
      </div>
      <div role="presentation" className="p7-rows">
        {tracks.map((track, index) => {
          const isCurrent = currentTrack?.id === track.id;
          return (
            <div
              key={`${track.id}-${index}`}
              role="row"
              aria-selected={isCurrent}
              className="main-trackList-trackListRow main-trackList-trackListRowGrid"
              onDoubleClick={() => playQueue(tracks, index)}
            >
              <span role="gridcell" className="main-trackList-rowMarker">
                {isCurrent && isPlaying ? (
                  <span className="p7-bars" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <span className="p7-index">{index + 1}</span>
                )}
                <button
                  type="button"
                  className="main-trackList-rowImagePlayButton"
                  aria-label={t('trackList.playAria', { title: track.title })}
                  onClick={() => playQueue(tracks, index)}
                >
                  <Play />
                </button>
              </span>
              <span role="gridcell" className="p7-cell-title">
                <span className="main-trackList-rowTitle" title={track.title}>
                  {track.title}
                </span>
                <span className="p7-cell-artist">{track.artist ?? t('common.unknownArtist')}</span>
              </span>
              {showAlbum ? (
                <span role="gridcell" className="p7-cell-album">
                  {track.album ?? '—'}
                </span>
              ) : null}
              <span role="gridcell" className="p7-col-plays">
                {track.play_count ? numberFormat.format(track.play_count) : '—'}
              </span>
              <span role="gridcell" className="p7-cell-actions">
                <FavoriteButton kind="track" id={track.id} />
                <AddToPlaylistButton trackId={track.id} />
                {onMove ? (
                  <>
                    <button
                      type="button"
                      disabled={busy || index === 0}
                      aria-label={t('trackList.moveUpAria')}
                      onClick={() => onMove(track, index, -1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      type="button"
                      disabled={busy || index === tracks.length - 1}
                      aria-label={t('trackList.moveDownAria')}
                      onClick={() => onMove(track, index, 1)}
                    >
                      <ArrowDown />
                    </button>
                  </>
                ) : null}
                {onRemove ? (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('trackList.removeAria', { title: track.title })}
                    onClick={() => onRemove(track, index)}
                  >
                    <Trash2 />
                  </button>
                ) : null}
              </span>
              <span role="gridcell" className="p7-cell-duration">
                {formatDuration(track.duration)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

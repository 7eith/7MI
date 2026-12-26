import { useQuery } from '@tanstack/react-query';

import { FavoriteButton } from '../../../../components/FavoriteButton';
import { api } from '../../../../lib/api';
import { useI18n } from '../../../../lib/i18n';
import { usePlayer } from '../../../../lib/player';
import { useRouter } from '../../../../lib/router';
import { Artwork } from './Artwork';

export function NowPlayingPanel() {
  const { t } = useI18n();
  const { navigate } = useRouter();
  const { currentTrack, queue, currentIndex, jumpTo } = usePlayer();
  const artistId = currentTrack?.artist_id ?? null;
  const artistQuery = useQuery({
    queryKey: ['library', 'artist', artistId],
    queryFn: () => api.artist(artistId as string),
    enabled: artistId !== null,
    staleTime: 60_000,
  });
  const artist = artistQuery.data?.artist;
  const upcoming = queue.slice(currentIndex + 1, currentIndex + 6);

  return (
    <div className="Root__right-sidebar">
      <aside aria-label={t('pioneer.nowPlaying')} className="main-nowPlayingView-section">
        <h2 className="p7-now-context">{currentTrack?.album ?? t('pioneer.nowPlaying')}</h2>
        <div className="main-nowPlayingView-coverArt">
          <Artwork url={currentTrack?.artwork_url} />
        </div>
        <div className="p7-now-title">
          <div>
            <p className="main-trackInfo-name" title={currentTrack?.title}>
              {currentTrack?.title ?? t('player.noTrack')}
            </p>
            {artistId ? (
              <button type="button" onClick={() => navigate(`/artists/${encodeURIComponent(artistId)}`)}>
                {currentTrack?.artist ?? t('common.unknownArtist')}
              </button>
            ) : (
              <p>{currentTrack?.artist ?? ''}</p>
            )}
          </div>
          {currentTrack ? <FavoriteButton kind="track" id={currentTrack.id} /> : null}
        </div>

        {artist ? (
          <button
            type="button"
            className="main-nowPlayingView-aboutArtist"
            onClick={() => navigate(`/artists/${encodeURIComponent(artist.id)}`)}
          >
            <span className="p7-about-heading">{t('pioneer.aboutArtist')}</span>
            <Artwork url={artist.artwork_url ?? artist.image_url ?? currentTrack?.artwork_url} />
            <span className="p7-about-name">{artist.name}</span>
          </button>
        ) : null}

        {upcoming.length > 0 ? (
          <section className="p7-now-queue">
            <header>
              <h3>{t('pioneer.nextInQueue')}</h3>
              <button type="button" onClick={() => navigate('/queue')}>
                {t('pioneer.openQueue')}
              </button>
            </header>
            {upcoming.map((track, offset) => (
              <button
                key={`${track.id}-${offset}`}
                type="button"
                onClick={() => jumpTo(currentIndex + 1 + offset)}
              >
                <Artwork url={track.artwork_url} />
                <span className="p7-library-text">
                  <span className="p7-library-title">{track.title}</span>
                  <span className="p7-library-detail">{track.artist ?? t('common.unknownArtist')}</span>
                </span>
              </button>
            ))}
          </section>
        ) : null}
      </aside>
    </div>
  );
}

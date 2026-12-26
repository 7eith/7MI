import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { RemoteAlbumRow } from '../../components/requests';
import { Row } from '../../components/Row';
import { AlbumTile, TrackRow } from '../../components/rows';
import { Empty, Failure, GUTTER, Header, Loading, SectionTitle } from '../../components/Screen';
import { LcdText } from '../../components/surfaces';
import { TextField } from '../../components/TextField';
import { api } from '../../lib/api';
import { t } from '../../lib/i18n';
import type { Album, SearchItem, Track } from '../../lib/types';

function toTrack(item: SearchItem): Track {
  return {
    id: item.id,
    title: item.title,
    artist: item.artist,
    artist_id: null,
    album: item.album ?? null,
    album_id: null,
    duration: item.duration ?? null,
    bit_rate: null,
    suffix: item.format ?? null,
    artwork_url: item.artwork_url,
  };
}

function toAlbum(item: SearchItem): Album {
  return {
    id: item.id,
    name: item.title,
    artist: item.artist,
    artist_id: null,
    artwork_url: item.artwork_url,
    song_count: null,
    duration: null,
    year: item.year,
  };
}

export default function SearchScreen() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 450);
    return () => clearTimeout(timer);
  }, [text]);

  const local = useQuery({
    queryKey: ['search', term],
    queryFn: () => api.search(term),
    enabled: term.length > 0,
  });
  // MusicBrainz est lent et limité : seulement à partir de trois lettres.
  const remote = useQuery({
    queryKey: ['remote', term],
    queryFn: () => api.searchRemote(term),
    enabled: term.length > 2,
    retry: false,
  });

  const results = useMemo(() => {
    const items = local.data?.local ?? [];
    return {
      artists: items.filter((item) => item.kind === 'artist'),
      albums: items.filter((item) => item.kind === 'album').map(toAlbum),
      tracks: items.filter((item) => item.kind === 'track').map(toTrack),
      count: items.length,
    };
  }, [local.data]);
  const missing = remote.data?.albums.filter((album) => !album.available) ?? [];
  const access = remote.data?.access;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Header title={t('search')}>
        <TextField
          label={t('search')}
          hideLabel
          placeholder={t('searchHint')}
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => setTerm(text.trim())}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
        />
      </Header>

      {!term ? (
        <Empty text={t('searchEmpty')} />
      ) : local.isPending ? (
        <Loading />
      ) : local.isError ? (
        <Failure error={local.error} onRetry={() => void local.refetch()} />
      ) : results.count === 0 ? (
        <Empty text={t('noResult')} />
      ) : null}

      {results.artists.length > 0 ? (
        <View>
          <SectionTitle>{t('artists')}</SectionTitle>
          {results.artists.map((artist) => (
            <Row
              key={artist.id}
              title={artist.title}
              artwork={artist.artwork_url}
              onPress={() => router.push({ pathname: '/artist/[id]', params: { id: artist.id } })}
            />
          ))}
        </View>
      ) : null}
      {results.albums.length > 0 ? (
        <View>
          <SectionTitle>{t('albums')}</SectionTitle>
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.shelf}
          >
            {results.albums.map((album) => <AlbumTile key={album.id} album={album} size={128} />)}
          </ScrollView>
        </View>
      ) : null}
      {results.tracks.length > 0 ? (
        <View>
          <SectionTitle>{t('tracks')}</SectionTitle>
          {results.tracks.map((track, position) => (
            <TrackRow key={track.id} track={track} tracks={results.tracks} position={position} />
          ))}
        </View>
      ) : null}

      {term.length > 2 && !local.isPending ? (
        <View>
          <SectionTitle>{t('missing')}</SectionTitle>
          {access && !access.can_request ? (
            <LcdText tone="soft" style={styles.note}>
              {t(access.lidarr_configured ? 'requestsAdmin' : 'requestsOff')}
            </LcdText>
          ) : access?.requires_approval ? (
            <LcdText tone="soft" style={styles.note}>{t('approval')}</LcdText>
          ) : null}
          {remote.isPending ? (
            <Loading text={t('remoteLoading')} />
          ) : remote.isError ? (
            <Failure error={remote.error} onRetry={() => void remote.refetch()} />
          ) : missing.length === 0 ? (
            <Empty text={t('remoteEmpty')} />
          ) : (
            missing.map((album) => (
              <RemoteAlbumRow key={album.mbid} album={album} canRequest={!!access?.can_request} />
            ))
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 20 },
  shelf: { paddingHorizontal: GUTTER, gap: 12 },
  note: { paddingHorizontal: GUTTER, paddingBottom: 6 },
});

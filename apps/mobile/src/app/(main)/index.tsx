import { useQuery } from '@tanstack/react-query';
import { Play } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Cover } from '../../components/Cover';
import { Oel } from '../../components/Oel';
import { AlbumTile, TrackRow } from '../../components/rows';
import { Empty, Failure, GUTTER, Loading, SectionTitle } from '../../components/Screen';
import { LcdText } from '../../components/surfaces';
import { api } from '../../lib/api';
import { t } from '../../lib/i18n';
import { usePlayer } from '../../lib/player';
import { glass, useTheme } from '../../lib/theme';
import type { Mix } from '../../lib/types';

const TILE = 136;

function Shelf({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <SectionTitle>{title}</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
        {children}
      </ScrollView>
    </View>
  );
}

function MixTile({ mix }: { mix: Mix }) {
  const { playQueue } = usePlayer();
  const { alpha, tint } = useTheme();
  const covers = [...new Set(mix.tracks.map((track) => track.artwork_url).filter(Boolean))];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('play')} ${mix.title}`}
      onPress={() => playQueue(mix.tracks)}
      style={({ pressed }) => [
        styles.mix,
        { borderColor: alpha(0.45), backgroundColor: alpha(pressed ? 0.24 : 0.08) },
      ]}
    >
      <Cover url={covers[0]} size={64} />
      <LcdText face="lcd" size={22} tone="bright" numberOfLines={2} style={styles.mixTitle}>
        {mix.title}
      </LcdText>
      <Play size={20} color={tint} fill={tint} />
    </Pressable>
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { tint } = useTheme();
  const home = useQuery({ queryKey: ['home'], queryFn: api.home });
  // Les mixes sont un plus : leur absence ne bloque pas l'accueil.
  const mixes = useQuery({ queryKey: ['mixes'], queryFn: api.mixes });
  const lists = mixes.data?.mixes.filter((mix) => mix.tracks.length > 0) ?? [];
  const data = home.data;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={home.isRefetching}
          onRefresh={() => void Promise.all([home.refetch(), mixes.refetch()])}
          colors={[tint]}
          progressBackgroundColor={glass.deep}
          progressViewOffset={insets.top}
        />
      }
    >
      <Oel style={{ height: 96, marginTop: insets.top }} />

      {home.isPending ? (
        <Loading />
      ) : home.isError ? (
        <Failure error={home.error} onRetry={() => void home.refetch()} />
      ) : null}

      {lists.length > 0 ? (
        <Shelf title={t('mixes')}>
          {lists.map((mix) => <MixTile key={mix.id} mix={mix} />)}
        </Shelf>
      ) : null}
      {data && data.recently_added.length > 0 ? (
        <Shelf title={t('added')}>
          {data.recently_added.map((album) => <AlbumTile key={album.id} album={album} size={TILE} />)}
        </Shelf>
      ) : null}
      {data && data.frequent.length > 0 ? (
        <Shelf title={t('frequent')}>
          {data.frequent.map((album) => <AlbumTile key={album.id} album={album} size={TILE} />)}
        </Shelf>
      ) : null}
      {data && data.recently_played.length > 0 ? (
        <View>
          <SectionTitle>{t('played')}</SectionTitle>
          {data.recently_played.map((track, position) => (
            <TrackRow
              key={`${track.id}-${position}`}
              track={track}
              tracks={data.recently_played}
              position={position}
            />
          ))}
        </View>
      ) : null}
      {data && data.recently_added.length === 0 && data.recently_played.length === 0 ? (
        <Empty text={t('emptyLibrary')} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 20 },
  shelf: { paddingHorizontal: GUTTER, gap: 12 },
  mix: {
    width: 236,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 4,
    padding: 7,
    paddingRight: 12,
  },
  mixTitle: { flex: 1 },
});

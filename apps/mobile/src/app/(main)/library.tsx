import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { Row } from '../../components/Row';
import { AlbumTile, TrackRow } from '../../components/rows';
import { Empty, Failure, GUTTER, Header, Loading } from '../../components/Screen';
import { LcdText } from '../../components/surfaces';
import { api } from '../../lib/api';
import { useFavorites } from '../../lib/data';
import { t } from '../../lib/i18n';
import type { Key } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';

const TABS = ['albums', 'artists', 'playlists', 'favorites'] as const satisfies readonly Key[];
type Tab = (typeof TABS)[number];

const PAGE = 48;

export default function LibraryScreen() {
  const [tab, setTab] = useState<Tab>('albums');
  const List = { albums: Albums, artists: Artists, playlists: Playlists, favorites: Favorites }[tab];
  return (
    <View style={styles.fill}>
      <Header title={t('library')} />
      <Tabs value={tab} onChange={setTab} />
      <List />
    </View>
  );
}

function Tabs({ value, onChange }: { value: Tab; onChange: (tab: Tab) => void }) {
  const { alpha, tint, tap } = useTheme();
  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
        accessibilityRole="tablist"
      >
        {TABS.map((tab) => {
          const active = tab === value;
          return (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPressIn={tap}
              onPress={() => onChange(tab)}
              style={[
                styles.tab,
                { borderColor: alpha(0.5), backgroundColor: active ? tint : 'transparent' },
              ]}
            >
              <LcdText style={active && styles.activeTab}>{t(tab)}</LcdText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function Albums() {
  const { width } = useWindowDimensions();
  const columns = Math.max(2, Math.floor(width / 190));
  const size = Math.floor((width - GUTTER * 2 - 12 * (columns - 1)) / columns);
  const query = useInfiniteQuery({
    queryKey: ['albums'],
    queryFn: ({ pageParam }) => api.albums('alphabeticalByName', PAGE, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.albums.length === PAGE ? pages.length * PAGE : undefined,
  });
  if (query.isPending) return <Loading />;
  if (query.isError) return <Failure error={query.error} onRetry={() => void query.refetch()} />;
  return (
    <FlatList
      key={columns}
      data={query.data.pages.flatMap((page) => page.albums)}
      numColumns={columns}
      keyExtractor={(album) => album.id}
      renderItem={({ item }) => <AlbumTile album={item} size={size} />}
      columnWrapperStyle={styles.columns}
      contentContainerStyle={styles.grid}
      ListEmptyComponent={<Empty text={t('emptyLibrary')} />}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
    />
  );
}

function Artists() {
  const router = useRouter();
  const query = useQuery({ queryKey: ['artists'], queryFn: api.artists });
  if (query.isPending) return <Loading />;
  if (query.isError) return <Failure error={query.error} onRetry={() => void query.refetch()} />;
  return (
    <FlatList
      data={query.data.artists}
      keyExtractor={(artist) => artist.id}
      renderItem={({ item }) => (
        <Row
          title={item.name}
          detail={item.album_count ? `${item.album_count} ${t('albums').toLowerCase()}` : undefined}
          artwork={item.artwork_url}
          onPress={() => router.push({ pathname: '/artist/[id]', params: { id: item.id } })}
        />
      )}
      ListEmptyComponent={<Empty text={t('emptyLibrary')} />}
    />
  );
}

function Playlists() {
  const router = useRouter();
  const query = useQuery({ queryKey: ['playlists'], queryFn: api.playlists });
  if (query.isPending) return <Loading />;
  if (query.isError) return <Failure error={query.error} onRetry={() => void query.refetch()} />;
  return (
    <FlatList
      data={query.data.playlists}
      keyExtractor={(playlist) => playlist.id}
      renderItem={({ item }) => (
        <Row
          title={item.name}
          detail={`${item.track_count} ${t('tracks').toLowerCase()}`}
          artwork={null}
          onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: item.id } })}
        />
      )}
      ListEmptyComponent={<Empty />}
    />
  );
}

function Favorites() {
  const query = useFavorites();
  if (query.isPending) return <Loading />;
  if (query.isError) return <Failure error={query.error} onRetry={() => void query.refetch()} />;
  const { tracks, albums } = query.data;
  return (
    <FlatList
      data={tracks}
      keyExtractor={(track) => track.id}
      renderItem={({ item, index }) => <TrackRow track={item} tracks={tracks} position={index} />}
      ListHeaderComponent={
        albums.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
            {albums.map((album) => <AlbumTile key={album.id} album={album} size={128} />)}
          </ScrollView>
        ) : undefined
      }
      ListEmptyComponent={albums.length === 0 ? <Empty /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabs: { paddingHorizontal: GUTTER, paddingBottom: 12, gap: 8 },
  tab: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: 4, paddingHorizontal: 14 },
  activeTab: { color: '#02060c' },
  columns: { gap: 12 },
  grid: { paddingHorizontal: GUTTER, paddingBottom: 20, gap: 16 },
  shelf: { paddingHorizontal: GUTTER, paddingBottom: 12, gap: 12 },
});

import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';

import { AlbumTile } from '../../../components/rows';
import { Empty, Failure, GUTTER, Header, Loading } from '../../../components/Screen';
import { api } from '../../../lib/api';

export default function ArtistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const query = useQuery({ queryKey: ['artist', id], queryFn: () => api.artist(id) });
  const size = Math.floor((width - GUTTER * 2 - 12) / 2);
  return (
    <FlatList
      data={query.data?.albums ?? []}
      numColumns={2}
      keyExtractor={(album) => album.id}
      renderItem={({ item }) => <AlbumTile album={item} size={size} />}
      columnWrapperStyle={styles.columns}
      contentContainerStyle={styles.grid}
      ListHeaderComponent={
        <View style={styles.header}>
          <Header title={query.data?.artist.name ?? ''} back />
        </View>
      }
      ListEmptyComponent={
        query.isPending ? (
          <Loading />
        ) : query.isError ? (
          <Failure error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <Empty />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  header: { marginHorizontal: -GUTTER },
  columns: { gap: 12 },
  grid: { paddingHorizontal: GUTTER, paddingBottom: 20, gap: 16 },
});

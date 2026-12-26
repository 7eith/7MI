import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Collection } from '../../../components/Collection';
import { Failure, Header, Loading } from '../../../components/Screen';
import { api } from '../../../lib/api';
import { duration, join } from '../../../lib/format';

export default function AlbumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['album', id], queryFn: () => api.album(id) });
  if (!query.data) {
    return (
      <View>
        <Header title="" back />
        {query.isError ? (
          <Failure error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <Loading />
        )}
      </View>
    );
  }
  const { album, tracks } = query.data;
  return (
    <Collection
      title={album.name}
      detail={join(album.artist, album.year, duration(album.duration))}
      artwork={album.artwork_url}
      tracks={tracks}
      numbered
    />
  );
}

import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Collection } from '../../../components/Collection';
import { Failure, Header, Loading } from '../../../components/Screen';
import { api } from '../../../lib/api';
import { t } from '../../../lib/i18n';

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['playlist', id], queryFn: () => api.playlist(id) });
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
  const { playlist, tracks } = query.data;
  return (
    <Collection
      title={playlist.name}
      detail={`${playlist.track_count} ${t('tracks').toLowerCase()}`}
      artwork={tracks.find((track) => track.artwork_url)?.artwork_url}
      tracks={tracks}
    />
  );
}

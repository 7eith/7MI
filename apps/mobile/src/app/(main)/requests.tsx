import { FlatList } from 'react-native';

import { RequestRow } from '../../components/requests';
import { Empty, Failure, Header, Loading } from '../../components/Screen';
import { useRequests } from '../../lib/data';
import { t } from '../../lib/i18n';

export default function RequestsScreen() {
  const { data, isPending, isError, error, refetch, isRefetching } = useRequests();
  return (
    <FlatList
      data={data?.requests ?? []}
      keyExtractor={(request) => request.id}
      renderItem={({ item }) => <RequestRow request={item} />}
      ListHeaderComponent={<Header title={t('requests')} />}
      ListEmptyComponent={
        isPending ? (
          <Loading />
        ) : isError ? (
          <Failure error={error} onRetry={() => void refetch()} />
        ) : (
          <Empty
            text={t(data.access.lidarr_configured ? 'requestsEmpty' : 'requestsOff')}
          />
        )
      }
      refreshing={isRefetching && !isPending}
      onRefresh={() => void refetch()}
    />
  );
}

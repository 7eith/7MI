import { useRouter } from 'expo-router';
import { Alert, Platform, StyleSheet, View } from 'react-native';

import { api } from '../lib/api';
import { useRequestAction, useRequests } from '../lib/data';
import { join } from '../lib/format';
import { errorText, stateText, t } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import type { MusicRequest, RemoteAlbum, RequestState } from '../lib/types';
import { LcdButton } from './Key';
import { Row } from './Row';
import { LcdText } from './surfaces';

function State({ state, progress }: { state: RequestState; progress?: number | null }) {
  const { alpha } = useTheme();
  return (
    <View style={[styles.state, { borderColor: alpha(0.35) }]}>
      <LcdText size={14}>
        {stateText(state)}
        {state === 'processing' && progress != null ? ` ${progress} %` : ''}
      </LcdText>
    </View>
  );
}

export function RemoteAlbumRow({ album, canRequest }: { album: RemoteAlbum; canRequest: boolean }) {
  const { data } = useRequests();
  const create = useRequestAction(api.createRequest);
  const mine = data?.requests.find((request) => request.mbid === album.mbid);
  const closed = !mine || mine.state === 'rejected' || mine.state === 'cancelled';
  return (
    <Row
      title={album.title}
      detail={join(album.artist, album.year, album.release_type)}
      artwork={album.artwork_url}
      note={create.isError ? errorText(create.error) : undefined}
    >
      <View style={styles.actions}>
        {!closed ? (
          <State state={mine.state} progress={mine.progress} />
        ) : canRequest ? (
          <LcdButton
            text={t('request')}
            label={`${t('request')} ${album.title}`}
            disabled={create.isPending}
            onPress={() => create.mutate(album.mbid)}
          />
        ) : null}
      </View>
    </Row>
  );
}

export function RequestRow({ request }: { request: MusicRequest }) {
  const router = useRouter();
  const cancel = useRequestAction(api.cancelRequest);
  const retry = useRequestAction(api.retryRequest);
  const failure = cancel.error ?? retry.error;
  const busy = cancel.isPending || retry.isPending;
  const albumId = request.state === 'available' ? request.album_id : null;

  const confirmCancel = () => {
    // Alert n'existe pas dans l'aperçu web.
    if (Platform.OS === 'web') {
      cancel.mutate(request.id);
      return;
    }
    Alert.alert(t('cancelRequest'), request.title, [
      { text: t('keep'), style: 'cancel' },
      { text: t('cancel'), style: 'destructive', onPress: () => cancel.mutate(request.id) },
    ]);
  };

  return (
    <View>
      <Row
        title={request.title}
        detail={join(request.artist, request.year)}
        artwork={request.artwork_url}
        note={failure ? errorText(failure) : request.error_code ? errorText(request.error_code) : undefined}
        onPress={
          albumId ? () => router.push({ pathname: '/album/[id]', params: { id: albumId } }) : undefined
        }
      >
        <View style={styles.actions}>
          <State state={request.state} progress={request.progress} />
        </View>
      </Row>
      {['pending_approval', 'requested', 'failed'].includes(request.state) ? (
        <View style={styles.buttons}>
          {request.state === 'failed' ? (
            <LcdButton text={t('retry')} disabled={busy} onPress={() => retry.mutate(request.id)} />
          ) : null}
          <LcdButton text={t('cancel')} disabled={busy} onPress={confirmCancel} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  state: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 5 },
  actions: { paddingRight: 16 },
  buttons: { flexDirection: 'row', gap: 10, paddingLeft: 76, paddingBottom: 12 },
});

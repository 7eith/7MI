import { Play, Shuffle } from 'lucide-react-native';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';

import { t } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import type { Track } from '../lib/types';
import { Cover } from './Cover';
import { LcdButton } from './Key';
import { TrackRow } from './rows';
import { Empty, GUTTER, Header } from './Screen';
import { LcdText } from './surfaces';

/** Page d'un album ou d'une playlist. */
export function Collection({
  title,
  detail,
  artwork,
  tracks,
  numbered,
}: {
  title: string;
  detail: string;
  artwork: string | null | undefined;
  tracks: Track[];
  numbered?: boolean;
}) {
  const { playQueue } = usePlayer();
  const { width } = useWindowDimensions();
  return (
    <FlatList
      data={tracks}
      keyExtractor={(track, position) => `${track.id}-${position}`}
      renderItem={({ item, index }) => (
        <TrackRow track={item} tracks={tracks} position={index} numbered={numbered} />
      )}
      ListHeaderComponent={
        <View>
          <Header title={title} back />
          <View style={styles.summary}>
            <Cover url={artwork} size={Math.min(150, width * 0.38)} />
            <View style={styles.side}>
              <LcdText tone="soft" numberOfLines={3}>{detail}</LcdText>
              <LcdButton
                solid
                icon={Play}
                text={t('play')}
                disabled={tracks.length === 0}
                onPress={() => playQueue(tracks, 0, false)}
              />
              <LcdButton
                icon={Shuffle}
                text={t('shuffle')}
                disabled={tracks.length === 0}
                onPress={() => playQueue(tracks, Math.floor(Math.random() * tracks.length), true)}
              />
            </View>
          </View>
        </View>
      }
      ListEmptyComponent={<Empty />}
    />
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', gap: 14, paddingHorizontal: GUTTER, paddingBottom: 14 },
  side: { flex: 1, justifyContent: 'space-between', gap: 8 },
});

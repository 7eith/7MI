import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { Panel } from '../components/Panel';
import { Empty, Failure, Loading } from '../components/Screen';
import { LcdText } from '../components/surfaces';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { usePlayer, useProgress } from '../lib/player';
import { useTheme } from '../lib/theme';
import type { LyricLine } from '../lib/types';

export default function LyricsScreen() {
  const { track } = usePlayer();
  const query = useQuery({
    queryKey: ['lyrics', track?.id],
    queryFn: () => api.lyrics(track?.id ?? ''),
    enabled: !!track,
  });
  const lyrics = query.data?.lyrics;
  return (
    <Panel title={track?.title ?? t('lyrics')}>
      {!track ? (
        <Empty text={t('noLyrics')} />
      ) : query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Failure error={query.error} onRetry={() => void query.refetch()} />
      ) : lyrics?.synced && lyrics.lines.length > 0 ? (
        <Synced key={track.id} lines={lyrics.lines} />
      ) : lyrics?.plain || lyrics?.lines.length ? (
        <ScrollView contentContainerStyle={styles.plain}>
          <LcdText size={18}>
            {lyrics.plain ?? lyrics.lines.map((line) => line.text).join('\n')}
          </LcdText>
        </ScrollView>
      ) : (
        <Empty text={t('noLyrics')} />
      )}
    </Panel>
  );
}

function Synced({ lines }: { lines: LyricLine[] }) {
  const { seek } = usePlayer();
  const { position } = useProgress();
  const { animate } = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const tops = useRef<number[]>([]);
  const height = useRef(0);
  // Après un défilement au doigt, on laisse lire quelques secondes.
  const touchedAt = useRef(0);

  let current = -1;
  lines.forEach((line, item) => {
    if (line.start !== null && line.start <= position + 0.25) current = item;
  });

  useEffect(() => {
    const top = tops.current[current];
    if (top === undefined || Date.now() - touchedAt.current < 4000) return;
    scroll.current?.scrollTo({ y: Math.max(0, top - height.current * 0.35), animated: animate });
  }, [current, animate]);

  return (
    <ScrollView
      ref={scroll}
      onLayout={({ nativeEvent }) => {
        height.current = nativeEvent.layout.height;
      }}
      onScrollBeginDrag={() => {
        touchedAt.current = Date.now();
      }}
      contentContainerStyle={styles.synced}
    >
      {lines.map((line, item) => (
        <Pressable
          key={item}
          accessibilityRole="button"
          disabled={line.start === null}
          onPress={() => {
            touchedAt.current = 0;
            seek(line.start ?? 0);
          }}
          onLayout={({ nativeEvent }) => {
            tops.current[item] = nativeEvent.layout.y;
          }}
          style={styles.line}
        >
          <LcdText face="lcd" size={28} tone={item === current ? 'bright' : 'soft'}>
            {line.text || '...'}
          </LcdText>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  plain: { padding: 18 },
  synced: { paddingHorizontal: 18, paddingVertical: 40 },
  line: { minHeight: 48, justifyContent: 'center', paddingVertical: 6 },
});

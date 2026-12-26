import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { duration as clock } from '../lib/format';
import { t } from '../lib/i18n';
import { usePlayer, useProgress } from '../lib/player';
import { useTheme } from '../lib/theme';
import { LcdText } from './surfaces';

const SEGMENTS = 44;

/** Position dans le morceau, en segments lumineux comme un VU-mètre. */
export function SeekBar() {
  const { seek } = usePlayer();
  const { position, duration } = useProgress();
  const { tint, glow, alpha } = useTheme();
  const [drag, setDrag] = useState<number | null>(null);

  const latest = useRef({ seek, duration });
  latest.current = { seek, duration };
  const width = useRef(1);
  const gesture = useRef({ start: 0, ratio: 0 }).current;

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.duration > 0,
      onMoveShouldSetPanResponder: () => latest.current.duration > 0,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => {
        gesture.start = nativeEvent.locationX;
        gesture.ratio = Math.min(1, Math.max(0, gesture.start / width.current));
        setDrag(gesture.ratio);
      },
      onPanResponderMove: (_, { dx }) => {
        gesture.ratio = Math.min(1, Math.max(0, (gesture.start + dx) / width.current));
        setDrag(gesture.ratio);
      },
      onPanResponderRelease: () => {
        latest.current.seek(gesture.ratio * latest.current.duration);
        setDrag(null);
      },
      onPanResponderTerminate: () => setDrag(null),
    }),
  ).current;

  const ratio = drag ?? (duration > 0 ? Math.min(1, position / duration) : 0);
  const shown = drag === null ? position : drag * duration;
  const lit = Math.round(ratio * SEGMENTS);

  return (
    <View>
      <View
        {...responder.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('seek')}
        accessibilityValue={{ text: `${clock(shown)} / ${clock(duration)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) =>
          seek(position + (nativeEvent.actionName === 'increment' ? 10 : -10))
        }
        onLayout={({ nativeEvent }) => {
          width.current = nativeEvent.layout.width || 1;
        }}
        style={styles.touch}
      >
        <View style={styles.bar}>
          {Array.from({ length: SEGMENTS }, (_, segment) => (
            <View
              key={segment}
              style={[
                styles.segment,
                {
                  backgroundColor:
                    segment >= lit ? alpha(0.16) : segment === lit - 1 ? glow : tint,
                },
              ]}
            />
          ))}
        </View>
      </View>
      <View style={styles.times}>
        <LcdText face="lcd" size={20}>{clock(shown)}</LcdText>
        <LcdText face="lcd" size={20} tone="soft">{duration > 0 ? clock(duration) : '-:--'}</LcdText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { height: 36, justifyContent: 'center' },
  bar: { height: 12, flexDirection: 'row', gap: 2, pointerEvents: 'none' },
  segment: { flex: 1 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 },
});

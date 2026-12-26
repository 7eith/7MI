import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronDown, Heart, ListMusic, MicVocal, MonitorPlay, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Cover } from '../components/Cover';
import { Key } from '../components/Key';
import { Knob } from '../components/Knob';
import { Marquee } from '../components/Marquee';
import { Oel } from '../components/Oel';
import { SeekBar } from '../components/SeekBar';
import { Engraved, Glass, LcdText, Metal } from '../components/surfaces';
import { useFavoriteTrack } from '../lib/data';
import { join } from '../lib/format';
import { t } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { CLIPS, useTheme } from '../lib/theme';

export default function PlayerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { settings, update } = useTheme();
  const player = usePlayer();
  const { track, error, buffering, repeat, shuffle } = player;
  const { favorite, toggle: toggleFavorite } = useFavoriteTrack(track);
  const [stage, setStage] = useState({ width: 0, height: 0 });

  const short = height < 700;
  const knob = Math.min(width * 0.46, short ? 148 : 196);
  const cover = Math.floor(Math.min(stage.width - 28, stage.height - 20));
  const nextClip = CLIPS[(CLIPS.indexOf(settings.clip) + 1) % CLIPS.length];
  const repeatText = t(repeat === 'one' ? 'repeatOne' : repeat === 'all' ? 'repeatAll' : 'repeatOff');

  return (
    <Metal style={[styles.face, { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 8 }]}>
      <StatusBar style="dark" />
      <View style={styles.top}>
        <Key label={t('close')} icon={ChevronDown} onPress={() => router.back()} />
        <Engraved style={styles.brand}>7MI</Engraved>
        <Key label={t('queue')} icon={ListMusic} onPress={() => router.push('/queue')} />
      </View>

      <Glass style={styles.glass}>
        <View style={styles.stage} onLayout={({ nativeEvent }) => setStage(nativeEvent.layout)}>
          {cover > 0 ? <Cover url={track?.artwork_url} size={cover} /> : null}
        </View>
        <View style={styles.info}>
          <Marquee text={track?.title ?? t('standby')} size={short ? 30 : 36} />
          <LcdText size={16} numberOfLines={1}>
            {track ? join(track.artist, track.album) : t('standbyText')}
          </LcdText>
          {error ? (
            <LcdText tone="bright" accessibilityRole="alert" numberOfLines={2}>
              {t('playError', { reason: error })}
            </LcdText>
          ) : (
            <LcdText size={14} tone="soft" numberOfLines={1}>
              {buffering
                ? t('loading')
                : join(
                    track?.suffix?.toUpperCase(),
                    player.quality === 'original'
                      ? track?.bit_rate && `${track.bit_rate} kbps`
                      : `${player.quality} kbps`,
                  ) || ' '}
            </LcdText>
          )}
          <SeekBar />
        </View>
      </Glass>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('display')}
        onPress={() => update({ clip: nextClip })}
      >
        <Glass style={{ height: short ? 44 : 62 }}>
          <Oel style={styles.fill} />
        </Glass>
      </Pressable>

      <View style={styles.controls}>
        <View style={styles.side}>
          <Key role="switch" label={t('shuffle')} icon={Shuffle} text="SHUF" lit={shuffle} disabled={!track} onPress={player.toggleShuffle} style={styles.sideKey} />
          <Key label={t('previous')} icon={SkipBack} fill disabled={!track} onPress={player.previous} style={styles.sideKey} />
        </View>
        <Knob size={knob} />
        <View style={styles.side}>
          <Key label={repeatText} icon={repeat === 'one' ? Repeat1 : Repeat} text="RPT" lit={repeat !== 'off'} disabled={!track} onPress={player.cycleRepeat} style={styles.sideKey} />
          <Key label={t('next')} icon={SkipForward} fill disabled={!track} onPress={player.next} style={styles.sideKey} />
        </View>
      </View>

      <View style={styles.strip}>
        <Key label={t('lyrics')} icon={MicVocal} text="LYRICS" disabled={!track} onPress={() => router.push('/lyrics')} style={styles.stripKey} />
        <Key
          role="switch"
          label={t('favorites')}
          icon={Heart}
          text="LIKE"
          fill={favorite}
          lit={favorite}
          disabled={!track}
          onPress={toggleFavorite}
          style={styles.stripKey}
        />
        <Key label={t('display')} icon={MonitorPlay} text="OEL" onPress={() => update({ clip: nextClip })} style={styles.stripKey} />
      </View>
    </Metal>
  );
}

const styles = StyleSheet.create({
  face: { flex: 1, paddingHorizontal: 10, gap: 10 },
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { fontSize: 24 },
  glass: { flex: 1 },
  stage: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  info: { paddingHorizontal: 14, paddingBottom: 8, gap: 2 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { gap: 12 },
  sideKey: { width: 72, height: 62 },
  strip: { flexDirection: 'row', gap: 3 },
  stripKey: { flex: 1, height: 52 },
});

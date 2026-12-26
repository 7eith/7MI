import { useRouter } from 'expo-router';
import { EllipsisVertical } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { duration, join } from '../lib/format';
import { t } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { useTheme } from '../lib/theme';
import type { Album, Track } from '../lib/types';
import { Cover } from './Cover';
import { Row } from './Row';
import { useTrackMenu } from './TrackMenu';
import { LcdText } from './surfaces';

export const TrackRow = memo(function TrackRow({
  track,
  tracks,
  position,
  numbered,
}: {
  track: Track;
  tracks: Track[];
  position: number;
  /** Numéro à la place de la pochette, sur la page d'un album. */
  numbered?: boolean;
}) {
  const { track: current, playQueue } = usePlayer();
  const { tint } = useTheme();
  const openMenu = useTrackMenu();
  const active = current?.id === track.id;
  return (
    <Row
      title={track.title}
      detail={join(numbered ? null : track.artist, duration(track.duration))}
      artwork={numbered ? undefined : track.artwork_url}
      lead={
        numbered ? (
          <LcdText face="lcd" size={24} tone={active ? 'bright' : 'soft'} style={styles.number}>
            {String(position + 1).padStart(2, '0')}
          </LcdText>
        ) : null
      }
      active={active}
      onPress={() => playQueue(tracks, position)}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('options', { title: track.title })}
        onPress={() => openMenu(track)}
        style={styles.more}
      >
        <EllipsisVertical size={20} color={tint} />
      </Pressable>
    </Row>
  );
});

export function AlbumTile({ album, size }: { album: Album; size: number }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={join(album.name, album.artist)}
      onPress={() => router.push({ pathname: '/album/[id]', params: { id: album.id } })}
      style={({ pressed }) => [{ width: size }, pressed && { opacity: 0.7 }]}
    >
      <Cover url={album.artwork_url} size={size} />
      <LcdText tone="bright" numberOfLines={1} style={styles.tileTitle}>{album.name}</LcdText>
      <LcdText size={14} tone="soft" numberOfLines={1}>{join(album.artist, album.year)}</LcdText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  number: { width: 30 },
  more: { width: 52, height: 56, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { marginTop: 6 },
});

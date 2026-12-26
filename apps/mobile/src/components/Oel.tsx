import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { usePlayer } from '../lib/player';
import { useTheme } from '../lib/theme';
import type { ClipId } from '../lib/theme';

/** Images blanches sur fond transparent, teintées par l'app. Les images d'un clip sont empilées. */
const SOURCES: Record<ClipId, { image: number; frames: number; ratio: number }> = {
  'still_bgp01.lkd': { image: require('../../assets/oel/still_bgp01.png'), frames: 1, ratio: 256 / 48 },
  'still_bgp02.lkd': { image: require('../../assets/oel/still_bgp02.png'), frames: 1, ratio: 256 / 48 },
  'still_bgp03.lkd': { image: require('../../assets/oel/still_bgp03.png'), frames: 1, ratio: 256 / 48 },
  'still_bgp04.lkd': { image: require('../../assets/oel/still_bgp04.png'), frames: 1, ratio: 256 / 48 },
  'alt_bgv1.lkd': { image: require('../../assets/oel/alt_bgv1.png'), frames: 29, ratio: 128 / 33 },
};

const FRAME_MS = 60;

/** Écran OEL : l'image du clip remplit la largeur, centrée en hauteur. */
export function Oel({ clip, style }: { clip?: ClipId; style?: StyleProp<ViewStyle> }) {
  const { settings, glow, animate } = useTheme();
  const { playing } = usePlayer();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [frame, setFrame] = useState(0);
  const { image, frames, ratio } = SOURCES[clip ?? settings.clip];
  const moving = frames > 1 && animate && playing;

  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => setFrame((value) => (value + 1) % frames), FRAME_MS);
    return () => clearInterval(timer);
  }, [moving, frames]);

  const width = Math.max(size.width, size.height * ratio);
  const height = width / ratio;

  return (
    <View
      style={[styles.window, style]}
      onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}
      importantForAccessibility="no-hide-descendants"
    >
      {size.width > 0 ? (
        <View
          style={{
            position: 'absolute',
            left: (size.width - width) / 2,
            top: (size.height - height) / 2,
            width,
            height,
            overflow: 'hidden',
          }}
        >
          <Image
            source={image}
            tintColor={glow}
            contentFit="fill"
            style={{ width, height: height * frames, marginTop: -height * (frame % frames) }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  window: { overflow: 'hidden', backgroundColor: '#000' },
});

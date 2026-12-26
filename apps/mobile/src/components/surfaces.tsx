import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { StyleProp, TextProps, TextStyle, ViewStyle } from 'react-native';

import { chrome, font, glass, useTheme } from '../lib/theme';

/** Métal brossé de la façade. */
export function Metal({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <LinearGradient
      colors={[chrome.shine, chrome.light, chrome.mid, chrome.base, chrome.shade]}
      locations={[0, 0.06, 0.3, 0.7, 1]}
      style={style}
    >
      {children}
    </LinearGradient>
  );
}

/** Vitre de l'écran, enfoncée dans la façade. */
export function Glass({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { alpha } = useTheme();
  return (
    <View style={[styles.bezel, style]}>
      <LinearGradient
        colors={[glass.rim, glass.deep, glass.void]}
        locations={[0, 0.35, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, styles.rim, { borderColor: alpha(0.16) }]} />
      {children}
    </View>
  );
}

type Tone = 'bright' | 'main' | 'soft';

interface LcdTextProps extends TextProps {
  /** `lcd` pour les titres et les chiffres, `text` pour tout le reste. */
  face?: 'lcd' | 'text';
  size?: number;
  tone?: Tone;
  style?: StyleProp<TextStyle>;
}

/** Texte lumineux de l'écran. */
export function LcdText({ face = 'text', size = 15, tone = 'main', style, ...props }: LcdTextProps) {
  const { tint, glow, alpha } = useTheme();
  const color = { bright: '#effcff', main: tint, soft: alpha(0.74) }[tone];
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      {...props}
      style={[
        {
          color,
          fontFamily: font[face],
          fontSize: size,
          lineHeight: Math.round(size * (face === 'lcd' ? 1.05 : 1.35)),
        },
        face === 'lcd' && {
          textShadowColor: tone === 'soft' ? alpha(0.35) : `${glow}88`,
          textShadowRadius: size > 24 ? 9 : 5,
        },
        style,
      ]}
    />
  );
}

/** Lettrage gravé dans le métal. */
export function Engraved({ style, ...props }: TextProps) {
  return <Text maxFontSizeMultiplier={1.2} {...props} style={[styles.engraved, style]} />;
}

const styles = StyleSheet.create({
  bezel: {
    overflow: 'hidden',
    borderRadius: 8,
    borderWidth: 2,
    borderTopColor: '#0a0d12',
    borderLeftColor: '#14181f',
    borderRightColor: '#14181f',
    borderBottomColor: chrome.shine,
    backgroundColor: glass.void,
  },
  rim: { borderWidth: 1, borderRadius: 6, pointerEvents: 'none' },
  engraved: {
    color: chrome.ink,
    fontFamily: font.key,
    fontSize: 11,
    textShadowColor: 'rgba(255,255,255,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 0,
  },
});

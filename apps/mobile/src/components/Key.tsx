import { LinearGradient } from 'expo-linear-gradient';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { chrome, useTheme } from '../lib/theme';
import { Engraved, LcdText } from './surfaces';

interface KeyProps {
  label: string;
  icon?: LucideIcon;
  /** Lettrage visible ; sans lui, `label` reste lu par TalkBack. */
  text?: string;
  textSize?: number;
  lit?: boolean;
  disabled?: boolean;
  onPress: () => void;
  iconSize?: number;
  fill?: boolean;
  role?: 'button' | 'tab' | 'switch';
  style?: StyleProp<ViewStyle>;
}

/** Touche de la façade : elle s'enfonce, et son voyant s'allume quand elle est active. */
export function Key({
  label,
  icon: Icon,
  text,
  textSize = 11,
  lit,
  disabled,
  onPress,
  iconSize = 22,
  fill,
  role = 'button',
  style,
}: KeyProps) {
  const { tint, glow, tap } = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{
        disabled,
        ...(role === 'tab' ? { selected: lit } : role === 'switch' ? { checked: lit } : {}),
      }}
      disabled={disabled}
      onPressIn={tap}
      onPress={onPress}
      style={[styles.key, style]}
    >
      {({ pressed }) => (
        <>
          <LinearGradient
            colors={
              pressed
                ? [chrome.shade, chrome.base, chrome.mid]
                : [chrome.shine, chrome.light, chrome.base]
            }
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.content, pressed && styles.pressed, disabled && styles.disabled]}>
            {Icon ? (
              <Icon
                size={iconSize}
                color={chrome.ink}
                fill={fill ? chrome.ink : 'none'}
                strokeWidth={2.2}
              />
            ) : null}
            {text ? (
              <Engraved numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: textSize }}>
                {text}
              </Engraved>
            ) : null}
          </View>
          {lit === undefined ? null : (
            <View
              style={[
                styles.led,
                lit && { backgroundColor: glow, boxShadow: `0 0 8px 1px ${tint}` },
              ]}
            />
          )}
        </>
      )}
    </Pressable>
  );
}

/** Bouton lumineux posé sur l'écran. */
export function LcdButton({
  text,
  label,
  icon: Icon,
  solid,
  disabled,
  onPress,
  style,
}: {
  text: string;
  label?: string;
  icon?: LucideIcon;
  solid?: boolean;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { tint, alpha, tap } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? text}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPressIn={tap}
      onPress={onPress}
      style={({ pressed }) => [
        styles.lcdButton,
        { borderColor: alpha(0.6), backgroundColor: solid ? tint : alpha(pressed ? 0.3 : 0.08) },
        solid && pressed && { opacity: 0.8 },
        disabled && styles.disabled,
        style,
      ]}
    >
      {Icon ? <Icon size={18} color={solid ? chrome.ink : tint} strokeWidth={2.2} /> : null}
      <LcdText style={solid && { color: '#02060c' }}>{text}</LcdText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  key: {
    minHeight: 48,
    minWidth: 48,
    overflow: 'hidden',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: chrome.edge,
  },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 4 },
  pressed: { transform: [{ translateY: 1 }] },
  disabled: { opacity: 0.4 },
  led: {
    position: 'absolute',
    bottom: 3,
    alignSelf: 'center',
    width: 16,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(20,26,38,0.45)',
  },
  lcdButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 14,
  },
});

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../lib/theme';
import { Cover } from './Cover';
import { GUTTER } from './Screen';
import { LcdText } from './surfaces';

/** Ligne d'écran : pochette, deux lignes de texte, puis une action éventuelle. */
export function Row({
  title,
  detail,
  artwork,
  lead,
  active,
  note,
  onPress,
  children,
}: {
  title: string;
  detail?: string;
  /** `undefined` : pas de pochette. */
  artwork?: string | null;
  lead?: ReactNode;
  active?: boolean;
  note?: string;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const { alpha } = useTheme();
  const body = (
    <>
      {lead}
      {artwork === undefined ? null : <Cover url={artwork} size={48} />}
      <View style={styles.text}>
        <LcdText size={16} tone="bright" numberOfLines={1}>{title}</LcdText>
        {detail ? <LcdText size={14} tone="soft" numberOfLines={1}>{detail}</LcdText> : null}
        {note ? <LcdText size={14}>{note}</LcdText> : null}
      </View>
    </>
  );
  return (
    <View style={[styles.row, active && { backgroundColor: alpha(0.14) }]}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          onPress={onPress}
          android_ripple={{ color: alpha(0.2) }}
          style={styles.press}
        >
          {body}
        </Pressable>
      ) : (
        <View style={styles.press}>{body}</View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center' },
  press: {
    flex: 1,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: GUTTER,
    paddingRight: 8,
    paddingVertical: 8,
  },
  text: { flex: 1 },
});

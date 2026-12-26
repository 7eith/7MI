import { forwardRef } from 'react';
import type { ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';

import { font, useTheme } from '../lib/theme';
import { LcdText } from './surfaces';

export const TextField = forwardRef<
  ComponentRef<typeof TextInput>,
  TextInputProps & { label: string; hint?: string; hideLabel?: boolean }
>(function TextField({ label, hint, hideLabel, style, ...props }, ref) {
  const { tint, alpha } = useTheme();
  return (
    <View style={styles.field}>
      {hideLabel ? null : <LcdText size={14}>{label}</LcdText>}
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={alpha(0.6)}
        selectionColor={tint}
        cursorColor={tint}
        maxFontSizeMultiplier={1.4}
        {...props}
        style={[styles.input, { borderColor: alpha(0.5), backgroundColor: alpha(0.07) }, style]}
      />
      {hint ? <LcdText size={14} tone="soft">{hint}</LcdText> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 12,
    color: '#effcff',
    fontFamily: font.text,
    fontSize: 17,
  },
});

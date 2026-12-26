import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { useTheme } from '../lib/theme';
import { LcdText } from './surfaces';

const GAP = 48;

/** Titre qui défile seulement s'il dépasse. */
export function Marquee({ text, size }: { text: string; size: number }) {
  const { animate } = useTheme();
  const [box, setBox] = useState(0);
  const [content, setContent] = useState(0);
  const offset = useRef(new Animated.Value(0)).current;
  const scrolls = animate && box > 0 && content > box + 1;

  useEffect(() => {
    offset.setValue(0);
    if (!scrolls) return;
    const distance = content + GAP;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1800),
        Animated.timing(offset, {
          toValue: -distance,
          duration: distance * 22,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [offset, scrolls, content, text]);

  return (
    <View
      style={styles.box}
      onLayout={({ nativeEvent }) => setBox(nativeEvent.layout.width)}
      accessible
      accessibilityLabel={text}
    >
      {/* Mesure du texte entier, invisible. */}
      <View style={styles.measure}>
        <LcdText
          face="lcd"
          size={size}
          numberOfLines={1}
          onLayout={({ nativeEvent }) => setContent(nativeEvent.layout.width)}
        >
          {text}
        </LcdText>
      </View>
      {scrolls ? (
        <Animated.View style={[styles.row, { transform: [{ translateX: offset }] }]}>
          <LcdText face="lcd" size={size} tone="bright" numberOfLines={1} style={{ marginRight: GAP }}>
            {text}
          </LcdText>
          <LcdText face="lcd" size={size} tone="bright" numberOfLines={1}>
            {text}
          </LcdText>
        </Animated.View>
      ) : (
        <LcdText face="lcd" size={size} tone="bright" numberOfLines={1}>
          {text}
        </LcdText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  measure: { position: 'absolute', width: 4000, flexDirection: 'row', opacity: 0 },
  row: { width: 8000, flexDirection: 'row' },
});

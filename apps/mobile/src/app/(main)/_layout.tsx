import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Deck } from '../../components/Deck';
import { glass } from '../../lib/theme';

export const unstable_settings = { anchor: 'index' };

export default function MainLayout() {
  return (
    <View style={styles.fill}>
      <View style={styles.fill}>
        <Stack
          screenOptions={{ headerShown: false, animation: 'fade', contentStyle: styles.fill }}
        />
      </View>
      <Deck />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: glass.void } });

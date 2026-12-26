import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronDown } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../lib/i18n';
import { Key } from './Key';
import { Engraved, Glass, Metal } from './surfaces';

/** Écran ouvert depuis le lecteur : façade, titre gravé et grande vitre. */
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <Metal style={[styles.face, { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 8 }]}>
      <StatusBar style="dark" />
      <View style={styles.top}>
        <Key label={t('close')} icon={ChevronDown} onPress={() => router.back()} />
        <Engraved style={styles.title} numberOfLines={1} accessibilityRole="header">{title}</Engraved>
      </View>
      <Glass style={styles.glass}>{children}</Glass>
    </Metal>
  );
}

const styles = StyleSheet.create({
  face: { flex: 1, paddingHorizontal: 10, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { flex: 1, fontSize: 18 },
  glass: { flex: 1 },
});

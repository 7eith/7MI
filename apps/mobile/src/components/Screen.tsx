import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { errorText, t } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { LcdButton } from './Key';
import { LcdText } from './surfaces';

/** Marge commune aux écrans. */
export const GUTTER = 16;

export function Header({
  title,
  back,
  children,
}: {
  title: string;
  back?: boolean;
  children?: ReactNode;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tint } = useTheme();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
      <View style={styles.titleRow}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('back')}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={styles.back}
          >
            <ChevronLeft size={28} color={tint} />
          </Pressable>
        ) : null}
        <LcdText
          face="lcd"
          size={36}
          tone="bright"
          numberOfLines={1}
          accessibilityRole="header"
          style={styles.title}
        >
          {title}
        </LcdText>
      </View>
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <LcdText face="lcd" size={25} accessibilityRole="header" style={styles.section}>
      {children}
    </LcdText>
  );
}

export function Loading({ text = t('loading') }: { text?: string }) {
  const { tint } = useTheme();
  return (
    <View style={styles.state} accessibilityLiveRegion="polite">
      <ActivityIndicator color={tint} />
      <LcdText tone="soft">{text}</LcdText>
    </View>
  );
}

export function Empty({ text = t('empty') }: { text?: string }) {
  return (
    <View style={styles.state}>
      <LcdText tone="soft" style={styles.centered}>{text}</LcdText>
    </View>
  );
}

export function Failure({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <View style={styles.state} accessibilityLiveRegion="polite">
      <LcdText style={styles.centered}>{errorText(error)}</LcdText>
      {onRetry ? <LcdButton text={t('retry')} onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: GUTTER, paddingBottom: 10, gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  back: { width: 48, height: 48, marginLeft: -14, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
  section: { paddingHorizontal: GUTTER, marginTop: 22, marginBottom: 8 },
  state: { alignItems: 'center', gap: 14, padding: 32 },
  centered: { textAlign: 'center' },
});

import { ShareTechMono_400Regular } from '@expo-google-fonts/share-tech-mono';
import { Silkscreen_400Regular } from '@expo-google-fonts/silkscreen';
import { VT323_400Regular } from '@expo-google-fonts/vt323';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { LcdButton } from '../components/Key';
import { Failure } from '../components/Screen';
import { TrackMenuProvider } from '../components/TrackMenu';
import { ApiError } from '../lib/api';
import { AuthProvider, useAuth } from '../lib/auth';
import { t } from '../lib/i18n';
import { PlayerProvider } from '../lib/player';
import { ThemeProvider, glass } from '../lib/theme';

void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      // Un refus du serveur ne changera pas en réessayant ; une coupure, peut-être.
      retry: (count, error) => count < 1 && error instanceof ApiError && error.status === 0,
    },
  },
});

export default function RootLayout() {
  const [ready, failed] = useFonts({
    ShareTechMono_400Regular,
    Silkscreen_400Regular,
    VT323_400Regular,
  });
  if (!ready && !failed) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <PlayerProvider>
          <AuthProvider>
            <TrackMenuProvider>
              <StatusBar style="light" />
              <Gate />
            </TrackMenuProvider>
          </AuthProvider>
        </PlayerProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function Gate() {
  const { status, user, restore, signOut } = useAuth();

  useEffect(() => {
    if (status !== 'loading') void SplashScreen.hideAsync();
  }, [status]);

  if (status === 'loading') return <View style={styles.fill} />;
  if (status === 'unreachable') {
    return (
      <View style={[styles.fill, styles.center]}>
        <Failure error="unreachable" onRetry={() => void restore()} />
        <LcdButton text={t('signOut')} onPress={() => void signOut()} />
      </View>
    );
  }

  const inside = status === 'signedIn' && !user?.must_change_password;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: styles.fill }}>
      <Stack.Protected guard={inside}>
        <Stack.Screen name="(main)" />
        <Stack.Screen name="player" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="queue" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="lyrics" options={{ animation: 'slide_from_bottom' }} />
      </Stack.Protected>
      <Stack.Protected guard={!inside}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: glass.void },
  center: { alignItems: 'center', justifyContent: 'center' },
});

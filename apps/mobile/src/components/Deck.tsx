import { usePathname, useRouter } from 'expo-router';
import { CloudDownload, House, LibraryBig, Pause, Play, Search, SkipForward, SlidersHorizontal } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../lib/i18n';
import { usePlayer, useProgress } from '../lib/player';
import { useTheme } from '../lib/theme';
import { Cover } from './Cover';
import { Key } from './Key';
import { Marquee } from './Marquee';
import { Glass, LcdText, Metal } from './surfaces';

const SOURCES = [
  { path: '/', key: 'home', text: 'home', icon: House },
  { path: '/search', key: 'search', text: 'searchKey', icon: Search },
  { path: '/library', key: 'library', text: 'libraryKey', icon: LibraryBig },
  { path: '/requests', key: 'requests', text: 'requests', icon: CloudDownload },
  { path: '/settings', key: 'settings', text: 'settings', icon: SlidersHorizontal },
] as const;

/** Bas de façade, toujours visible : le morceau en cours et les touches de source. */
export function Deck() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { track, playing, toggle, next } = usePlayer();

  const open = (path: (typeof SOURCES)[number]['path']) => {
    if (path === pathname) return;
    // L'accueil reste au fond de la pile : Retour y ramène, puis quitte l'app.
    if (path !== '/' && pathname === '/') router.push(path);
    else router.dismissTo(path);
  };

  return (
    <Metal style={[styles.deck, { paddingBottom: insets.bottom + 6 }]}>
      <View style={styles.now}>
        <Glass style={styles.glass}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              track ? `${t('nowPlaying')} : ${track.title}, ${track.artist ?? ''}` : t('standby')
            }
            disabled={!track}
            onPress={() => router.push('/player')}
            style={styles.track}
          >
            <Cover url={track?.artwork_url} size={40} />
            <View style={styles.text}>
              <Marquee text={track?.title ?? t('standby')} size={22} />
              <LcdText size={14} tone="soft" numberOfLines={1}>
                {track ? track.artist : t('standbyText')}
              </LcdText>
            </View>
          </Pressable>
          <Position />
        </Glass>
        <Key
          label={playing ? t('pause') : t('play')}
          icon={playing ? Pause : Play}
          fill
          disabled={!track}
          onPress={toggle}
          style={styles.transport}
        />
        <Key label={t('next')} icon={SkipForward} fill disabled={!track} onPress={next} style={styles.transport} />
      </View>
      <View style={styles.sources} accessibilityRole="tablist">
        {SOURCES.map(({ path, key, text, icon }) => (
          <Key
            key={path}
            role="tab"
            label={t(key)}
            text={t(text)}
            textSize={10}
            icon={icon}
            iconSize={20}
            lit={pathname === path}
            onPress={() => open(path)}
            style={styles.source}
          />
        ))}
      </View>
    </Metal>
  );
}

function Position() {
  const { position, duration } = useProgress();
  const { tint } = useTheme();
  const ratio = duration > 0 ? Math.min(1, position / duration) : 0;
  return <View style={[styles.position, { width: `${ratio * 100}%`, backgroundColor: tint }]} />;
}

const styles = StyleSheet.create({
  deck: { paddingTop: 7, paddingHorizontal: 7, gap: 6 },
  now: { flexDirection: 'row', gap: 5 },
  glass: { flex: 1, height: 58 },
  track: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 7 },
  text: { flex: 1 },
  position: { position: 'absolute', left: 0, bottom: 0, height: 2 },
  transport: { width: 52 },
  sources: { flexDirection: 'row', gap: 3 },
  source: { flex: 1, height: 56, minWidth: 0 },
});

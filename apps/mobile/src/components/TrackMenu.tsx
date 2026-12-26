import { useRouter } from 'expo-router';
import { Disc3, Heart, HeartOff, ListEnd, ListStart, Mic2 } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFavoriteTrack } from '../lib/data';
import { join } from '../lib/format';
import { t } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { useTheme } from '../lib/theme';
import type { Track } from '../lib/types';
import { Row } from './Row';
import { Glass, LcdText, Metal } from './surfaces';

const MenuContext = createContext<(track: Track) => void>(() => undefined);

export const useTrackMenu = () => useContext(MenuContext);

/** Menu d'un morceau, en tiroir au bas de l'écran. */
export function TrackMenuProvider({ children }: { children: ReactNode }) {
  const [track, setTrack] = useState<Track | null>(null);
  const close = () => setTrack(null);
  return (
    <MenuContext.Provider value={setTrack}>
      {children}
      <Modal
        visible={track !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <Pressable
          style={styles.backdrop}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel={t('close')}
        />
        {track ? <Menu track={track} close={close} /> : null}
      </Modal>
    </MenuContext.Provider>
  );
}

function Menu({ track, close }: { track: Track; close: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tint } = useTheme();
  const { add } = usePlayer();
  const { favorite, toggle } = useFavoriteTrack(track);

  const item = (Icon: LucideIcon, title: string, action: () => void) => (
    <Row
      title={title}
      lead={<Icon size={22} color={tint} />}
      onPress={() => {
        close();
        action();
      }}
    />
  );

  return (
    <Metal style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}>
      <Glass>
        <View style={styles.title}>
          <LcdText face="lcd" size={26} tone="bright" numberOfLines={1}>{track.title}</LcdText>
          <LcdText size={14} tone="soft" numberOfLines={1}>{join(track.artist, track.album)}</LcdText>
        </View>
        {item(ListStart, t('playNext'), () => add(track, 'next'))}
        {item(ListEnd, t('addToQueue'), () => add(track, 'last'))}
        {item(favorite ? HeartOff : Heart, t(favorite ? 'removeFavorite' : 'addFavorite'), toggle)}
        {track.album_id
          ? item(Disc3, t('goToAlbum'), () =>
              router.push({ pathname: '/album/[id]', params: { id: track.album_id as string } }),
            )
          : null}
        {track.artist_id
          ? item(Mic2, t('goToArtist'), () =>
              router.push({ pathname: '/artist/[id]', params: { id: track.artist_id as string } }),
            )
          : null}
      </Glass>
    </Metal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { padding: 8, borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: 'hidden' },
  title: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
});

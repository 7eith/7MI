import { Image } from 'expo-image';
import { Disc3 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { imageSource } from '../lib/api';
import { useTheme } from '../lib/theme';

export function Cover({
  url,
  size,
  style,
}: {
  url: string | null | undefined;
  size: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { alpha } = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  // Un nouvel objet à chaque rendu relancerait le chargement de l'image.
  const loaded = useMemo(() => imageSource(url), [url]);
  const source = failed === url ? null : loaded;
  return (
    <View
      style={[
        styles.frame,
        { width: size, height: size, borderColor: alpha(0.3), backgroundColor: alpha(0.06) },
        style,
      ]}
    >
      {source ? (
        <Image
          source={source}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          recyclingKey={url}
          onError={() => setFailed(url ?? null)}
        />
      ) : (
        <Disc3 size={size * 0.45} color={alpha(0.5)} strokeWidth={1.4} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1 },
});

import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { LcdButton } from '../../components/Key';
import { Oel } from '../../components/Oel';
import { GUTTER, Header, SectionTitle } from '../../components/Screen';
import { LcdText } from '../../components/surfaces';
import type { Quality } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { t } from '../../lib/i18n';
import { usePlayer } from '../../lib/player';
import { CLIPS, TINTS, useTheme } from '../../lib/theme';

const QUALITIES: Quality[] = ['original', '320', '192', '128'];

function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: T; text: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => (
        <LcdButton
          key={option.value}
          text={option.text}
          label={`${label} : ${option.text}`}
          solid={option.value === value}
          onPress={() => onChange(option.value)}
          style={styles.choice}
        />
      ))}
    </View>
  );
}

export default function SettingsScreen() {
  const { settings, update, tap, alpha } = useTheme();
  const { quality, setQuality } = usePlayer();
  const { user, signOut } = useAuth();
  const onOff = [
    { value: 'on', text: t('on') },
    { value: 'off', text: t('off') },
  ];

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Header title={t('settings')} />

      <SectionTitle>{t('tint')}</SectionTitle>
      <View style={styles.swatches}>
        {TINTS.map((tint) => (
          <Pressable
            key={tint.id}
            accessibilityRole="radio"
            accessibilityLabel={tint.id}
            accessibilityState={{ checked: tint.id === settings.tint }}
            onPressIn={tap}
            onPress={() => update({ tint: tint.id })}
            style={[styles.swatch, tint.id === settings.tint && { borderColor: tint.glow }]}
          >
            <View style={[styles.color, { backgroundColor: tint.primary }]} />
          </Pressable>
        ))}
      </View>

      <SectionTitle>{t('clip')}</SectionTitle>
      <View style={styles.clips}>
        {CLIPS.map((clip, position) => (
          <Pressable
            key={clip}
            accessibilityRole="radio"
            accessibilityLabel={`${t('clip')} ${position + 1}`}
            accessibilityState={{ checked: clip === settings.clip }}
            onPressIn={tap}
            onPress={() => update({ clip })}
            style={[styles.clip, { borderColor: alpha(clip === settings.clip ? 1 : 0.2) }]}
          >
            <Oel clip={clip} style={styles.fill} />
          </Pressable>
        ))}
      </View>

      <SectionTitle>{t('animation')}</SectionTitle>
      <Choices
        label={t('animation')}
        options={onOff}
        value={settings.animations ? 'on' : 'off'}
        onChange={(value) => update({ animations: value === 'on' })}
      />

      <SectionTitle>{t('haptics')}</SectionTitle>
      <Choices
        label={t('haptics')}
        options={onOff}
        value={settings.haptics ? 'on' : 'off'}
        onChange={(value) => update({ haptics: value === 'on' })}
      />

      <SectionTitle>{t('quality')}</SectionTitle>
      <Choices
        label={t('quality')}
        options={QUALITIES.map((value) => ({
          value,
          text: value === 'original' ? t('original') : value,
        }))}
        value={quality}
        onChange={setQuality}
      />
      <LcdText size={14} tone="soft" style={styles.note}>{t('qualityHint')}</LcdText>

      <SectionTitle>{t('account')}</SectionTitle>
      <View style={styles.account}>
        <LcdText>{user?.display_name || user?.username}</LcdText>
        <LcdButton text={t('signOut')} onPress={() => void signOut()} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 28 },
  fill: { flex: 1 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: GUTTER - 4 },
  swatch: { width: 48, height: 48, borderWidth: 2, borderRadius: 6, borderColor: 'transparent', padding: 6 },
  color: { flex: 1, borderRadius: 3 },
  clips: { paddingHorizontal: GUTTER, gap: 8 },
  clip: { height: 60, borderWidth: 2, borderRadius: 4, overflow: 'hidden' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: GUTTER },
  choice: { minWidth: 72 },
  note: { paddingHorizontal: GUTTER, paddingTop: 8 },
  account: { paddingHorizontal: GUTTER, gap: 12, alignItems: 'flex-start' },
});

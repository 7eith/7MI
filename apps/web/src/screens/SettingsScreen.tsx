import { Car, Headphones, Languages, Loader2, Palette, Save, SlidersHorizontal, Waves } from 'lucide-react';
import { useEffect, useState } from 'react';

import { PageHeader } from '../components/Feedback';
import { Notice, secondaryButtonClass, selectClass } from '../components/Form';
import { useTheme } from '../features/theme/pioneer/ThemeProvider';
import { PIONEER_CLIP_IDS, PIONEER_TINTS } from '../features/theme/pioneer/theme';
import { cn, formatBytes } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { Language } from '../lib/i18n';
import { useOffline } from '../lib/offline-context';
import { useRouter } from '../lib/router';
import {
  DEFAULT_EQ_BANDS,
  EQ_FREQUENCIES,
  PLAYBACK_QUALITY_VALUES,
  REPLAY_GAIN_VALUES,
  readCrossfade,
  readEqBands,
  readEqEnabled,
  readPlaybackQuality,
  readReplayGainMode,
  readScrobbleEnabled,
  usePreferences,
} from '../lib/preferences';
import type { PlaybackQuality, ReplayGainMode } from '../lib/preferences';

const EQ_PRESETS: Array<{ key: 'flat' | 'bass' | 'vocal'; bands: number[] }> = [
  { key: 'flat', bands: DEFAULT_EQ_BANDS },
  { key: 'bass', bands: [6, 5, 4, 2, 0, 0, 0, 0, -1, -1] },
  { key: 'vocal', bands: [-2, -1, 0, 1, 3, 4, 3, 1, 0, -1] },
];

export function SettingsScreen() {
  const { language, setLanguage, t } = useI18n();
  const { navigate } = useRouter();
  const { mode: themeMode, settings: pioneer, setMode, updateSettings } = useTheme();
  const { preferences, isLoading, error, setPreference, isSaving, saveError, refetch } =
    usePreferences();
  const { downloads, totalDownloadBytes, pendingMutations, online, syncing, syncNow } =
    useOffline();

  const quality = readPlaybackQuality(preferences);
  const scrobble = readScrobbleEnabled(preferences);
  const crossfade = readCrossfade(preferences);
  const replayGainMode = readReplayGainMode(preferences);
  const eqEnabled = readEqEnabled(preferences);
  const eqBands = readEqBands(preferences);
  const eqBandsKey = eqBands.join(',');
  const [eqDraft, setEqDraft] = useState<number[]>(eqBands);

  useEffect(() => {
    setEqDraft(eqBands);
  }, [eqBandsKey]);

  const commitEq = (bands: number[]) => {
    setEqDraft(bands);
    setPreference('playback.eq.bands', bands);
  };

  const replayGainLabels: Record<ReplayGainMode, string> = {
    off: t('settings.replayGain.off'),
    track: t('settings.replayGain.track'),
    album: t('settings.replayGain.album'),
  };

  const qualityLabels: Record<PlaybackQuality, { label: string; detail: string }> = {
    original: {
      label: t('settings.quality.original.label'),
      detail: t('settings.quality.original.detail'),
    },
    '320': { label: '320 kbps', detail: t('settings.quality.320.detail') },
    '192': { label: '192 kbps', detail: t('settings.quality.192.detail') },
    '128': { label: '128 kbps', detail: t('settings.quality.128.detail') },
  };

  const changeLanguage = (next: Language) => {
    setLanguage(next);
    setPreference('ui.language', next);
  };

  return (
    <div>
      <PageHeader
        eyebrow={t('settings.eyebrow')}
        title={t('settings.title')}
        subtitle={t('settings.subtitle')}
        actions={
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 font-mono text-[10px] text-muted">
            {isSaving ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-accent" /> {t('settings.saving')}
              </>
            ) : (
              <>
                <Save className="size-3.5 text-accent" /> {t('settings.saved')}
              </>
            )}
          </span>
        }
      />

      {isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-5 text-sm text-muted">
          <Loader2 className="size-4 animate-spin text-accent" />
          {t('settings.loading')}
        </div>
      ) : null}

      {error ? (
        <Notice variant="error" className="mb-5">
          {t('settings.loadError')}{' '}
          <button type="button" onClick={refetch} className="font-medium underline">
            {t('common.retry')}
          </button>
        </Notice>
      ) : null}

      {saveError ? (
        <Notice variant="error" className="mb-5">
          {t('settings.saveError')}
        </Notice>
      ) : null}

      {!isLoading && !error ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-center gap-2">
              <Headphones className="size-4 text-accent" />
              <h2 className="text-base font-semibold tracking-tight text-text">
                {t('settings.qualityHeading')}
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              {t('settings.qualityDescription')}
            </p>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-xs font-medium text-muted">
                {t('settings.maxBitrate')}
              </span>
              <select
                value={quality}
                onChange={(event) => setPreference('playback.quality', event.target.value)}
                className={selectClass}
              >
                {PLAYBACK_QUALITY_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {qualityLabels[value].label}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-3 rounded-xl border border-border bg-bg/60 px-3 py-2 text-xs leading-relaxed text-muted">
              {qualityLabels[quality].detail}
            </p>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-accent" />
              <h2 className="text-base font-semibold tracking-tight text-text">
                {t('settings.historyHeading')}
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              {t('settings.historyDescription')}
            </p>
            <label className="mt-4 flex items-start justify-between gap-4 rounded-xl border border-border bg-bg/60 p-3.5">
              <span>
                <span className="block text-sm font-medium text-text">
                  {t('settings.autoScrobble')}
                </span>
                <span className="mt-0.5 block text-xs text-muted">
                  {t('settings.autoScrobbleDetail')}
                </span>
              </span>
              <input
                type="checkbox"
                checked={scrobble}
                onChange={(event) => setPreference('playback.scrobble', event.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-[#c4a7ff]"
              />
            </label>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-center gap-2">
              <Waves className="size-4 text-accent" />
              <h2 className="text-base font-semibold tracking-tight text-text">
                {t('settings.enhancementsHeading')}
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              {t('settings.enhancementsDescription')}
            </p>

            <label className="mt-4 block">
              <span className="flex items-center justify-between text-xs font-medium text-muted">
                <span>{t('settings.crossfade')}</span>
                <span className="font-mono text-[11px] text-text">{crossfade.toFixed(1)} s</span>
              </span>
              <input
                type="range"
                min={0}
                max={12}
                step={0.5}
                value={crossfade}
                onChange={(event) => setPreference('playback.crossfade', Number(event.target.value))}
                aria-label={t('settings.crossfade')}
                className="range-accent mt-2 h-1 w-full cursor-pointer"
              />
              <span className="mt-1.5 block text-[11px] leading-relaxed text-faint">
                {t('settings.crossfadeHint')}
              </span>
            </label>

            <label className="mt-4 block">
              <span className="mb-1.5 block text-xs font-medium text-muted">
                {t('settings.replayGain')}
              </span>
              <select
                value={replayGainMode}
                onChange={(event) => setPreference('playback.replayGain', event.target.value)}
                className={selectClass}
              >
                {REPLAY_GAIN_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {replayGainLabels[value]}
                  </option>
                ))}
              </select>
              <span className="mt-1.5 block text-[11px] leading-relaxed text-faint">
                {t('settings.replayGainHint')}
              </span>
            </label>

            <p className="mt-4 rounded-xl border border-border bg-bg/60 px-3 py-2 text-[11px] leading-relaxed text-muted">
              {t('settings.shortcuts')}
            </p>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="size-4 text-accent" />
                  <h2 className="text-base font-semibold tracking-tight text-text">
                    {t('settings.eqHeading')}
                  </h2>
                </div>
                <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted">
                  {t('settings.eqDescription')}
                </p>
              </div>
              <label className="flex items-center gap-3 rounded-xl border border-border bg-bg/60 px-3.5 py-2.5">
                <span className="text-right">
                  <span className="block text-sm font-medium text-text">
                    {t('settings.eqEnabled')}
                  </span>
                  <span className="block text-[11px] text-muted">{t('settings.eqEnabledDetail')}</span>
                </span>
                <input
                  type="checkbox"
                  checked={eqEnabled}
                  onChange={(event) => setPreference('playback.eq.enabled', event.target.checked)}
                  className="size-4 shrink-0 accent-[#c4a7ff]"
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {EQ_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => commitEq([...preset.bands])}
                  className={secondaryButtonClass}
                >
                  {t(`settings.eqPreset${preset.key.charAt(0).toUpperCase()}${preset.key.slice(1)}` as
                    | 'settings.eqPresetFlat'
                    | 'settings.eqPresetBass'
                    | 'settings.eqPresetVocal')}
                </button>
              ))}
              <button
                type="button"
                onClick={() => commitEq([...DEFAULT_EQ_BANDS])}
                className="text-xs text-muted underline underline-offset-2 hover:text-text"
              >
                {t('settings.eqReset')}
              </button>
            </div>

            <div className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
              {EQ_FREQUENCIES.map((frequency, index) => {
                const value = eqDraft[index] ?? 0;
                const label = frequency >= 1000 ? `${frequency / 1000} kHz` : `${frequency} Hz`;
                return (
                  <label key={frequency} className="flex items-center gap-3">
                    <span className="w-14 shrink-0 font-mono text-[11px] text-muted">{label}</span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={value}
                      disabled={!eqEnabled}
                      onChange={(event) => {
                        const next = [...eqDraft];
                        next[index] = Number(event.target.value);
                        setEqDraft(next);
                      }}
                      onPointerUp={() => setPreference('playback.eq.bands', eqDraft)}
                      onKeyUp={() => setPreference('playback.eq.bands', eqDraft)}
                      onBlur={() => setPreference('playback.eq.bands', eqDraft)}
                      aria-label={t('settings.eqBandAria', { frequency })}
                      className="range-accent h-1 min-w-0 flex-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                    />
                    <span className="w-12 shrink-0 text-right font-mono text-[10px] text-faint">
                      {value > 0 ? '+' : ''}
                      {value} dB
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Palette className="size-4 text-accent" />
                  <h2 className="text-base font-semibold tracking-tight text-text">
                    {t('settings.themeHeading')}
                  </h2>
                </div>
                <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted">
                  {t('settings.themeDescription')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/car')}
                className={secondaryButtonClass}
              >
                <Car className="size-4 text-accent" />
                {t('settings.openCarMode')}
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {(['studio', 'pioneer'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  aria-pressed={themeMode === value}
                  className={cn(
                    'min-h-10 rounded-xl border px-3.5 text-sm font-medium transition-colors',
                    themeMode === value
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-border bg-bg/60 text-muted hover:border-border-strong hover:text-text',
                  )}
                >
                  {value === 'studio' ? t('settings.themeStudio') : t('settings.themePioneer')}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4 border-t border-border pt-4 md:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-medium text-muted">{t('settings.tintLabel')}</p>
                <div className="flex flex-wrap gap-2">
                  {PIONEER_TINTS.map((tint) => (
                    <button
                      key={tint.id}
                      type="button"
                      title={tint.label}
                      aria-label={tint.label}
                      aria-pressed={pioneer.tint === tint.id}
                      onClick={() => updateSettings({ tint: tint.id })}
                      className={cn(
                        'size-8 rounded-full border-2 transition-transform hover:scale-105',
                        pioneer.tint === tint.id
                          ? 'border-text ring-2 ring-accent/50'
                          : 'border-black/50',
                      )}
                      style={{ backgroundColor: tint.primary }}
                    />
                  ))}
                </div>
                <label className="mt-4 block">
                  <span className="mb-1.5 block text-xs font-medium text-muted">
                    {t('settings.oelClipLabel')}
                  </span>
                  <select
                    value={pioneer.clip}
                    onChange={(event) => updateSettings({ clip: event.target.value })}
                    className={selectClass}
                  >
                    {PIONEER_CLIP_IDS.map((clip) => (
                      <option key={clip} value={clip}>
                        {clip.replace(/\.lkd$/i, '')}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-3">
                <div>
                  <p className="mb-2 text-xs font-medium text-muted">{t('settings.performanceLabel')}</p>
                  <div className="flex flex-wrap gap-2">
                    {(['FULL', 'ECO'] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => updateSettings({ mode: value })}
                        aria-pressed={pioneer.mode === value}
                        className={cn(
                          'min-h-10 rounded-xl border px-3.5 text-sm font-medium transition-colors',
                          pioneer.mode === value
                            ? 'border-accent/60 bg-accent/15 text-accent'
                            : 'border-border bg-bg/60 text-muted hover:border-border-strong hover:text-text',
                        )}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      ['pulse', 'settings.pioneerPulse', 'settings.pioneerPulseDetail'],
                      ['animations', 'settings.pioneerAnimations', 'settings.pioneerAnimationsDetail'],
                      ['dim', 'settings.pioneerDim', 'settings.pioneerDimDetail'],
                    ] as const
                  ).map(([key, label, detail]) => (
                    <label
                      key={key}
                      className="flex items-start justify-between gap-2 rounded-xl border border-border bg-bg/60 p-2.5"
                    >
                      <span>
                        <span className="block text-xs font-medium text-text">{t(label)}</span>
                        <span className="mt-0.5 block text-[10px] leading-snug text-muted">
                          {t(detail)}
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={pioneer[key]}
                        onChange={(event) => updateSettings({ [key]: event.target.checked })}
                        className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5 lg:col-span-2">
            <div className="flex items-center gap-2">
              <Languages className="size-4 text-accent" />
              <h2 className="text-base font-semibold tracking-tight text-text">
                {t('settings.languageHeading')}
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              {t('settings.languageDescription')}
            </p>
            <label className="mt-4 block max-w-xs">
              <span className="mb-1.5 block text-xs font-medium text-muted">
                {t('settings.languageLabel')}
              </span>
              <select
                value={language}
                onChange={(event) => changeLanguage(event.target.value as Language)}
                className={selectClass}
              >
                <option value="en">{t('settings.languageEnglish')}</option>
                <option value="fr">{t('settings.languageFrench')}</option>
              </select>
            </label>
          </section>
        </div>
      ) : null}

      <section className="mt-6 rounded-2xl border border-border bg-surface/60 p-5 text-xs leading-relaxed text-muted">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-medium text-text">{t('settings.offlineHeading')}</p>
          <span
            className={cn(
              'rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider',
              online
                ? 'border-success/25 bg-success/10 text-success'
                : 'border-cyan/25 bg-cyan/10 text-cyan',
            )}
          >
            {online ? t('offline.online') : t('offline.offline')}
          </span>
        </div>
        <p className="mt-1">{t('settings.offlineDescription')}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-mono text-[11px] text-text">
            {t('downloads.storage', {
              count: downloads.length,
              size: formatBytes(totalDownloadBytes),
            })}
          </span>
          {pendingMutations > 0 ? (
            <span className="font-mono text-[11px] text-cyan">
              {t(pendingMutations === 1 ? 'offline.pending.one' : 'offline.pending.other', {
                count: pendingMutations,
              })}
            </span>
          ) : null}
          {online && pendingMutations > 0 ? (
            <button
              type="button"
              onClick={() => void syncNow()}
              disabled={syncing}
              className={secondaryButtonClass}
            >
              {syncing ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {t('offline.syncNow')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => navigate('/library?tab=downloads')}
            className="text-xs font-medium text-accent underline underline-offset-2 hover:text-text"
          >
            {t('downloads.open')}
          </button>
        </div>
      </section>
    </div>
  );
}

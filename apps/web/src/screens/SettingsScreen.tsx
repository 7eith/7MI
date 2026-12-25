import { Headphones, Languages, Loader2, Save, SlidersHorizontal } from 'lucide-react';

import { PageHeader } from '../components/Feedback';
import { Notice, selectClass } from '../components/Form';
import { useI18n } from '../lib/i18n';
import type { Language } from '../lib/i18n';
import { PLAYBACK_QUALITY_VALUES, readPlaybackQuality, readScrobbleEnabled, usePreferences } from '../lib/preferences';
import type { PlaybackQuality } from '../lib/preferences';

export function SettingsScreen() {
  const { language, setLanguage, t } = useI18n();
  const { preferences, isLoading, error, setPreference, isSaving, saveError, refetch } =
    usePreferences();

  const quality = readPlaybackQuality(preferences);
  const scrobble = readScrobbleEnabled(preferences);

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
                className="mt-0.5 size-4 shrink-0 accent-[#ffb020]"
              />
            </label>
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

      <section className="mt-6 rounded-2xl border border-dashed border-border-strong bg-surface/50 p-5 text-xs leading-relaxed text-muted">
        <p className="font-medium text-text">{t('settings.comingSoon')}</p>
        <p className="mt-1">{t('settings.comingSoonText')}</p>
      </section>
    </div>
  );
}

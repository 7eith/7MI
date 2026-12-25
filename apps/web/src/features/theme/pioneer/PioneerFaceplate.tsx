import {
  Disc3,
  ListMusic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { mediaUrl } from '../../../lib/api';
import { formatDuration } from '../../../lib/format';
import { useI18n } from '../../../lib/i18n';
import { usePlayer, usePlayerProgress } from '../../../lib/player';
import { readPlaybackQuality, usePreferences } from '../../../lib/preferences';
import { useRouter } from '../../../lib/router';
import { OelDisplay } from './OelDisplay';
import { useTheme } from './ThemeProvider';
import { nextClip } from './theme';

const PRESET_LABELS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];

export function PioneerFaceplate() {
  const { t } = useI18n();
  const { navigate } = useRouter();
  const { preferences } = usePreferences();
  const { settings, updateSettings } = useTheme();
  const {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    volume,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    jumpTo,
  } = usePlayer();
  const { currentTime, duration } = usePlayerProgress();

  const [att, setAtt] = useState(false);
  const savedVolumeRef = useRef(volume > 0 ? volume : 0.8);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  );
  const [albumFailed, setAlbumFailed] = useState(false);

  useEffect(() => {
    setAlbumFailed(false);
  }, [currentTrack?.artwork_url]);

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const totalDuration = duration > 0 ? duration : (currentTrack?.duration ?? 0);
  const quality = readPlaybackQuality(preferences);
  const qualityLabel = quality === 'original' ? 'ORIGINAL' : `${quality}KBPS`;
  const artwork = mediaUrl(currentTrack?.artwork_url);
  const presets = queue.slice(0, PRESET_LABELS.length);
  const title = currentTrack?.title ?? 'NO TRACK';
  const artist = currentTrack?.artist ?? (currentTrack ? t('common.unknownArtist') : '7MI READY');

  const toggleAtt = () => {
    if (!att) {
      savedVolumeRef.current = volume > 0 ? volume : 0.8;
      setVolume(0);
      setAtt(true);
    } else {
      setVolume(savedVolumeRef.current);
      setAtt(false);
    }
  };

  const onVolumeChange = (value: number) => {
    if (att) setAtt(false);
    setVolume(value);
  };

  return (
    <div
      className="pvfd-root w-full max-w-[1080px] select-none"
      data-pvfd-tint={settings.tint}
      data-pvfd-mode={settings.mode}
    >
      <div className="pvfd-faceplate flex flex-col gap-3">
        {/* Bandeau supérieur : marque, source, indicateurs, horloge */}
        <div className="flex items-center justify-between gap-3 px-1 text-[11px] font-semibold tracking-[0.16em] text-[#1a2030]">
          <div className="flex items-center gap-3">
            <span className="text-base font-black tracking-tight">7MI</span>
            <span className="rounded-sm border border-black/25 bg-black/10 px-2 py-0.5 text-[10px]">
              SOURCE · LIBRARY
            </span>
            <span className="hidden text-[10px] opacity-70 sm:inline">DEH-7MI · 2DIN</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 sm:inline-flex" aria-label="Network">
              <span className={online ? 'pvfd-led' : 'pvfd-led pvfd-led-off'} />
              <span className="text-[10px]">{online ? 'ONLINE' : 'OFFLINE'}</span>
            </span>
            <span className="hidden text-[10px] opacity-75 md:inline">{qualityLabel}</span>
            <span className="font-mono text-sm font-bold tracking-wider text-[#0d121d]">{clock}</span>
          </div>
        </div>

        {/* Écran principal : métadonnées LCD + OEL + pochette */}
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_auto] md:items-stretch">
          <div className="pvfd-lcd flex min-w-0 flex-col justify-between gap-2 rounded-lg p-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] opacity-70">
                {currentTrack ? 'NOW PLAYING' : 'STANDBY'}
              </p>
              <div className="pvfd-marquee mt-1 text-xl leading-tight font-bold tracking-tight sm:text-2xl">
                <span>{title}</span>
              </div>
              <p className="mt-1 truncate text-sm opacity-90">{artist}</p>
              {currentTrack?.album ? (
                <p className="mt-0.5 truncate text-xs opacity-65">
                  {currentTrack.album}
                  {currentTrack.year ? ` · ${currentTrack.year}` : ''}
                  {currentTrack.suffix ? ` · ${currentTrack.suffix.toUpperCase()}` : ''}
                </p>
              ) : null}
            </div>
            <div className="mt-2">
              <div className="flex items-center justify-between font-mono text-[11px] opacity-90">
                <span>{formatDuration(currentTime)}</span>
                <span>{totalDuration > 0 ? formatDuration(totalDuration) : '--:--'}</span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(totalDuration, 0)}
                step={1}
                value={Math.min(currentTime, totalDuration || 0)}
                disabled={!currentTrack || totalDuration <= 0}
                onChange={(event) => seek(Number(event.target.value))}
                aria-label={t('player.seekPosition')}
                className="pvfd-range mt-1 w-full cursor-pointer disabled:cursor-default disabled:opacity-40"
              />
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <OelDisplay
              clip={settings.clip}
              pulse={settings.pulse}
              mode={settings.mode}
              animations={settings.animations}
              className="rounded-lg"
            />
            <div className="pvfd-chassis-panel grid grid-cols-6 gap-1.5 rounded-lg p-1.5">
              {PRESET_LABELS.map((label, index) => {
                const track = presets[index];
                return (
                  <button
                    key={label}
                    type="button"
                    disabled={!track}
                    aria-current={index === currentIndex ? 'true' : undefined}
                    title={track ? `${label} · ${track.title}` : label}
                    onClick={() => jumpTo(index)}
                    className="pvfd-preset disabled:opacity-40"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pvfd-chassis-panel relative hidden aspect-square w-[8.5rem] shrink-0 overflow-hidden rounded-lg p-1.5 lg:block lg:w-[10rem]">
            {artwork && !albumFailed ? (
              <img
                src={artwork}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => setAlbumFailed(true)}
                className="size-full rounded-md border border-black/40 object-cover"
              />
            ) : (
              <div className="pvfd-lcd grid size-full place-items-center rounded-md">
                <Disc3 className="size-12 opacity-70" />
              </div>
            )}
          </div>
        </div>

        {/* Commandes : boutons matériels (≥ 48 px), transport, volume */}
        <div className="pvfd-chassis-panel flex flex-wrap items-center justify-between gap-3 rounded-xl p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={toggleAtt}
              aria-pressed={att}
              className="pvfd-button px-3 text-xs"
              title={t('car.attHint')}
            >
              ATT
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ dim: !settings.dim })}
              aria-pressed={settings.dim}
              className="pvfd-button px-3 text-xs"
              title={t('car.dimHint')}
            >
              DIM
            </button>
            <button
              type="button"
              onClick={() => navigate('/queue')}
              className="pvfd-button px-3 text-xs"
              title={t('player.queue')}
              aria-label={t('player.queue')}
            >
              <ListMusic className="mx-auto size-4" />
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ pulse: !settings.pulse })}
              aria-pressed={settings.pulse}
              className="pvfd-button px-3 text-xs"
              title={t('car.pulseHint')}
            >
              PULSE
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ clip: nextClip(settings.clip, 1) })}
              className="pvfd-button px-3 text-xs"
              title={t('car.clipHint')}
            >
              OEL
            </button>
            <button
              type="button"
              onClick={() =>
                updateSettings({ mode: settings.mode === 'FULL' ? 'ECO' : 'FULL' })
              }
              aria-pressed={settings.mode === 'ECO'}
              className="pvfd-button px-3 text-xs"
              title={t('car.modeHint')}
            >
              {settings.mode}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prev}
              disabled={!currentTrack}
              aria-label={t('player.previous')}
              className="pvfd-button grid place-items-center px-3"
            >
              <SkipBack className="size-5 fill-current" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              disabled={!currentTrack}
              aria-label={isPlaying ? t('player.pause') : t('player.play')}
              className="pvfd-button pvfd-button-active grid size-14 place-items-center rounded-full"
            >
              {isPlaying ? (
                <Pause className="size-6 fill-current" />
              ) : (
                <Play className="ml-0.5 size-6 fill-current" />
              )}
            </button>
            <button
              type="button"
              onClick={next}
              disabled={!currentTrack}
              aria-label={t('player.next')}
              className="pvfd-button grid place-items-center px-3"
            >
              <SkipForward className="size-5 fill-current" />
            </button>
          </div>

          <div className="flex min-w-[10rem] items-center gap-2">
            <div className="pvfd-knob hidden shrink-0 sm:block" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onVolumeChange(volume === 0 ? 0.8 : 0)}
              aria-label={volume === 0 ? t('player.unmute') : t('player.mute')}
              className="pvfd-button grid place-items-center px-2.5"
            >
              {volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(event) => onVolumeChange(Number(event.target.value))}
              aria-label={t('player.volume')}
              className="pvfd-range w-full min-w-[4.5rem] flex-1 cursor-pointer"
            />
            <span className="w-9 text-right font-mono text-[11px] text-[#1a2030]">
              {Math.round(volume * 100)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

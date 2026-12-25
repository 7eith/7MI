import { useEffect, useRef, useState } from 'react';

import { usePlayer } from '../../../lib/player';
import { loadClip, preloadNeighborClip } from './clips';
import { getTint } from './theme';
import { useTheme } from './ThemeProvider';
import type { DecodedClip } from './lkd';
import type { PioneerMode } from './theme';

const WIDTH = 256;
const HEIGHT = 64;
const FRAME_MS = 60; // ~16.7 fps, comme la référence carozerra/PioneerVFD

export interface OelDisplayProps {
  clip?: string;
  pulse?: boolean;
  mode?: PioneerMode;
  animations?: boolean;
  className?: string;
}

/**
 * Écran OEL 256×64 : rendu nearest-neighbor, glow/scanlines CSS, ~16.7 fps.
 * Pause si prefers-reduced-motion, hors écran, animations désactivées ou ECO.
 * PULSE dessine des barres de spectre via l'AnalyserNode Web Audio du lecteur.
 */
export function OelDisplay({
  clip,
  pulse = false,
  mode = 'FULL',
  animations = true,
  className,
}: OelDisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef(0);
  const { settings } = useTheme();
  const colorRef = useRef(getTint(settings.tint).primary);
  colorRef.current = getTint(settings.tint).primary;

  const { getAnalyser, isPlaying } = usePlayer();
  const [decoded, setDecoded] = useState<DecodedClip | null>(null);
  const [visible, setVisible] = useState(true);
  const [documentHidden, setDocumentHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (!clip) {
      setDecoded(null);
      return;
    }
    let cancelled = false;
    frameRef.current = 0;
    loadClip(clip)
      .then((result) => {
        if (cancelled) return;
        setDecoded(result);
        preloadNeighborClip(clip);
      })
      .catch(() => {
        if (!cancelled) setDecoded(null);
      });
    return () => {
      cancelled = true;
    };
  }, [clip]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const node = canvasRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setVisible(entry.isIntersecting);
      },
      { threshold: 0.01 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onVisibility = () => setDocumentHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.imageSmoothingEnabled = false;

    const draw = () => {
      context.clearRect(0, 0, WIDTH, HEIGHT);
      context.fillStyle = '#02060c';
      context.fillRect(0, 0, WIDTH, HEIGHT);

      if (decoded) {
        const frame = frameRef.current % decoded.frameCount;
        context.drawImage(
          decoded.canvas,
          0,
          frame * decoded.height,
          decoded.width,
          decoded.height,
          0,
          0,
          WIDTH,
          HEIGHT,
        );
      }

      if (pulse) {
        const analyser = getAnalyser();
        const color = colorRef.current;
        context.fillStyle = color;
        if (analyser) {
          const bins = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(bins);
          const bars = 32;
          const barWidth = WIDTH / bars;
          const maxHeight = decoded ? 26 : 54;
          context.globalAlpha = decoded ? 0.82 : 0.95;
          for (let index = 0; index < bars; index += 1) {
            const start = Math.floor((index / bars) * bins.length);
            const end = Math.max(start + 1, Math.floor(((index + 1) / bars) * bins.length));
            let sum = 0;
            for (let bin = start; bin < end; bin += 1) sum += bins[bin] ?? 0;
            const average = sum / (end - start) / 255;
            const height = Math.max(2, Math.round(average * maxHeight));
            const x = Math.round(index * barWidth);
            const width = Math.max(1, Math.floor(barWidth) - 2);
            context.fillRect(x + 1, HEIGHT - height, width, height);
          }
          context.globalAlpha = 1;
        } else if (!decoded) {
          // Pas encore de graphe audio : barres plates discrètes.
          context.globalAlpha = 0.5;
          for (let index = 0; index < 32; index += 1) {
            const height = 4 + ((index * 7) % 10);
            context.fillRect(index * 8 + 1, HEIGHT - height, 5, height);
          }
          context.globalAlpha = 1;
        }
      }

      if (!decoded && !pulse) {
        context.fillStyle = colorRef.current;
        context.font = 'bold 22px "JetBrains Mono Variable", monospace';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText('7MI', WIDTH / 2, HEIGHT / 2);
      }
    };

    const canAnimate =
      visible &&
      !documentHidden &&
      !reducedMotion &&
      animations &&
      (decoded !== null || pulse) &&
      (mode === 'FULL' || pulse);

    draw();
    if (!canAnimate) return;

    let raf = 0;
    let last = 0;
    const tick = (timestamp: number) => {
      if (timestamp - last >= FRAME_MS) {
        last = timestamp;
        if (decoded && mode === 'FULL') {
          frameRef.current = (frameRef.current + 1) % decoded.frameCount;
        }
        draw();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [
    decoded,
    pulse,
    mode,
    animations,
    visible,
    documentHidden,
    reducedMotion,
    getAnalyser,
    isPlaying,
    settings.tint,
  ]);

  return (
    <div
      className={`pvfd-lcd relative overflow-hidden rounded-md ${className ?? ''}`}
      role="img"
      aria-label={clip ? `OEL display: ${clip.replace(/\.lkd$/i, '')}` : 'OEL display'}
      data-oel-mode={mode}
    >
      <canvas
        ref={canvasRef}
        width={WIDTH}
        height={HEIGHT}
        className="block h-auto w-full"
        style={{ imageRendering: 'pixelated', aspectRatio: '4 / 1' }}
      />
      <div className="pvfd-scanlines pointer-events-none absolute inset-0" />
      <div className="pvfd-glow pointer-events-none absolute inset-0 rounded-md" />
    </div>
  );
}

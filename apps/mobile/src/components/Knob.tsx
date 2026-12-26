import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { t } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { chrome, useTheme } from '../lib/theme';

const STEPS = 30;
const SWEEP = 270;

function angleOf(x: number, y: number, center: number): number {
  return (Math.atan2(y - center, x - center) * 180) / Math.PI;
}

/** Molette de l'autoradio : tourner règle le volume, appuyer lance ou arrête la lecture. */
export function Knob({ size }: { size: number }) {
  const { volume, setVolume, toggle, playing, track } = usePlayer();
  const { tint, glow, alpha, tap } = useTheme();
  const [pressed, setPressed] = useState(false);

  const latest = useRef({ volume, setVolume, toggle, tap, size });
  latest.current = { volume, setVolume, toggle, tap, size };

  const gesture = useRef({ angle: 0, volume: 0, moved: 0 }).current;
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => {
        const { size: side, volume: start } = latest.current;
        gesture.angle = angleOf(nativeEvent.locationX, nativeEvent.locationY, side / 2);
        gesture.volume = start;
        gesture.moved = 0;
        setPressed(true);
      },
      onPanResponderMove: ({ nativeEvent }) => {
        const { size: side, setVolume: change, tap: tick } = latest.current;
        const center = side / 2;
        const { locationX: x, locationY: y } = nativeEvent;
        // Près du centre, l'angle saute au moindre tremblement du doigt.
        if (Math.hypot(x - center, y - center) < side * 0.12) return;
        const angle = angleOf(x, y, center);
        let delta = angle - gesture.angle;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        gesture.angle = angle;
        gesture.moved += Math.abs(delta);
        if (gesture.moved < 6) return;
        setPressed(false);
        const before = Math.round(gesture.volume * STEPS);
        gesture.volume = Math.min(1, Math.max(0, gesture.volume + delta / SWEEP));
        const after = Math.round(gesture.volume * STEPS);
        if (after !== before) {
          tick();
          change(after / STEPS);
        }
      },
      onPanResponderRelease: () => {
        setPressed(false);
        if (gesture.moved < 6) {
          latest.current.tap();
          latest.current.toggle();
        }
      },
      onPanResponderTerminate: () => setPressed(false),
    }),
  ).current;

  const center = size / 2;
  const ring = center - 5;
  const body = center * 0.74;
  const lit = Math.round(volume * STEPS);
  const icon = size * 0.085;

  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t('knob')}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(volume * 100) }}
      accessibilityActions={[
        { name: 'increment' },
        { name: 'decrement' },
        { name: 'activate', label: playing ? t('pause') : t('play') },
      ]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'increment') setVolume(volume + 0.1);
        if (nativeEvent.actionName === 'decrement') setVolume(volume - 0.1);
        if (nativeEvent.actionName === 'activate') toggle();
      }}
      style={{ width: size, height: size }}
    >
      <View style={styles.art}>
        <Svg width={size} height={size}>
          <Defs>
            <LinearGradient id="collar" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={chrome.edge} />
              <Stop offset="1" stopColor={chrome.shine} />
            </LinearGradient>
            <LinearGradient id="body" x1="0.2" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor="#f3f4f5" />
              <Stop offset="0.45" stopColor={chrome.mid} />
              <Stop offset="1" stopColor={chrome.dark} />
            </LinearGradient>
          </Defs>

          <Circle cx={center} cy={center} r={center - 1} fill="#0b0f15" />
          {Array.from({ length: STEPS + 1 }, (_, step) => {
            const angle = ((135 + (step / STEPS) * SWEEP) * Math.PI) / 180;
            const on = step <= lit && volume > 0;
            return (
              <Line
                key={step}
                x1={center + Math.cos(angle) * (ring - size * 0.055)}
                y1={center + Math.sin(angle) * (ring - size * 0.055)}
                x2={center + Math.cos(angle) * ring}
                y2={center + Math.sin(angle) * ring}
                stroke={on ? (step === lit ? glow : tint) : alpha(0.2)}
                strokeWidth={size * 0.018}
              />
            );
          })}
          <Circle cx={center} cy={center} r={body + 3} fill="url(#collar)" />
          <Circle cx={center} cy={center} r={body} fill="url(#body)" />
        </Svg>
      </View>

      {/* Seule la couronne tourne : le reflet du métal reste en place. */}
      <View style={[styles.art, { transform: [{ rotate: `${volume * SWEEP - SWEEP / 2}deg` }] }]}>
        <Svg width={size} height={size}>
          {Array.from({ length: 48 }, (_, groove) => {
            const angle = (groove / 48) * Math.PI * 2;
            return (
              <Line
                key={groove}
                x1={center + Math.cos(angle) * body * 0.86}
                y1={center + Math.sin(angle) * body * 0.86}
                x2={center + Math.cos(angle) * body * 0.97}
                y2={center + Math.sin(angle) * body * 0.97}
                stroke="rgba(20,26,38,0.4)"
                strokeWidth={1.2}
              />
            );
          })}
          <Line
            x1={center}
            y1={center - body * 0.96}
            x2={center}
            y2={center - body * 0.76}
            stroke={glow}
            strokeWidth={size * 0.024}
            strokeLinecap="round"
          />
        </Svg>
      </View>

      <View style={[styles.art, pressed && { transform: [{ scale: 0.96 }] }]}>
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id="cap" cx="0.4" cy="0.3" r="0.9">
              <Stop offset="0" stopColor={chrome.shine} />
              <Stop offset="0.6" stopColor={chrome.mid} />
              <Stop offset="1" stopColor={chrome.shade} />
            </RadialGradient>
          </Defs>
          <Circle cx={center} cy={center} r={body * 0.7} fill="url(#cap)" stroke={chrome.shade} />
          {playing ? (
            <>
              <Rect x={center - icon} y={center - icon} width={icon * 0.65} height={icon * 2} fill={chrome.ink} />
              <Rect x={center + icon * 0.35} y={center - icon} width={icon * 0.65} height={icon * 2} fill={chrome.ink} />
            </>
          ) : (
            <Path
              d={`M${center - icon * 0.75} ${center - icon * 1.1} L${center + icon * 1.1} ${center} L${center - icon * 0.75} ${center + icon * 1.1} Z`}
              fill={chrome.ink}
              opacity={track ? 1 : 0.4}
            />
          )}
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Les positions du doigt doivent rester relatives à la molette, pas à ses couches.
  art: { position: 'absolute', inset: 0, pointerEvents: 'none' },
});

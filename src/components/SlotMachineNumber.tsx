import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const DEFAULT_ROLL_DURATION_MS = 3500;
const DEFAULT_DIGIT_STAGGER_MS = 180;
const DEFAULT_SPINS = 1;
const DEFAULT_EASE = Easing.bezier(0.45, 0.02, 0.2, 1);

function SlotDigit({
  digit,
  delayMs,
  playId,
  fontSize,
  lineHeight,
  color,
  fontFamily,
  durationMs,
  spins,
  settleSteps,
  easing,
  changedOnly,
  onComplete,
}: {
  changedOnly: boolean;
  digit: number;
  delayMs: number;
  playId: number;
  fontSize: number;
  lineHeight: number;
  color: string;
  fontFamily: string;
  durationMs: number;
  spins: number;
  /** When > 0, only nudge this many digit steps into place (no full spin). */
  settleSteps: number;
  easing: typeof DEFAULT_EASE;
  onComplete?: () => void;
}) {
  const translateY = useSharedValue(0);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);
  const lastPlayIdRef = useRef(0);
  const lastDigitRef = useRef(digit);
  const endOffset =
    settleSteps > 0 ? -digit * lineHeight : -(spins * 10 + digit) * lineHeight;
  const startOffset =
    settleSteps > 0 ? -Math.max(0, digit - settleSteps) * lineHeight : 0;

  useEffect(() => {
    const previousDigit = lastDigitRef.current;
    lastDigitRef.current = digit;
    if (playId <= 0) {
      cancelAnimation(translateY);
      translateY.value = endOffset;
      lastPlayIdRef.current = 0;
      return;
    }
    // Same play, digit changed without a new playId — snap (no re-roll).
    if (playId === lastPlayIdRef.current) {
      translateY.value = endOffset;
      return;
    }
    lastPlayIdRef.current = playId;
    // New play but this position kept its glyph — leave it still.
    if (changedOnly && previousDigit === digit) {
      cancelAnimation(translateY);
      translateY.value = endOffset;
      return;
    }
    const notify = () => onCompleteRef.current?.();
    // Always cancel in-flight timing, then run a fresh settle into the target.
    // Scrub snaps often keep the same glyph (e.g. thousands digit) — animating from
    // the current offset to the same endOffset would be a no-op and look like a miss.
    cancelAnimation(translateY);
    let from = settleSteps > 0 ? startOffset : 0;
    if (from === endOffset) {
      // e.g. digit 0 where start==end — still travel settleSteps so the roll reads.
      from = endOffset - Math.max(settleSteps, 1) * lineHeight;
    }
    translateY.value = from;
    translateY.value = withDelay(
      delayMs,
      withTiming(endOffset, { duration: durationMs, easing }, (finished) => {
        if (finished) runOnJS(notify)();
      }),
    );
  }, [changedOnly, delayMs, digit, durationMs, easing, endOffset, lineHeight, playId, settleSteps, startOffset, translateY]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));

  const stripSpins = settleSteps > 0 ? 0 : spins;
  const strip: number[] = [];
  for (let spin = 0; spin <= stripSpins; spin += 1) {
    for (const value of DIGITS) strip.push(value);
  }

  return (
    <View style={[styles.digitWindow, { height: lineHeight, width: fontSize * 0.62 }]}>
      <Reanimated.View style={style}>
        {strip.map((value, index) => (
          <Text
            key={`${value}-${index}`}
            style={[styles.digit, { color, fontFamily, fontSize, height: lineHeight, lineHeight }]}
          >
            {value}
          </Text>
        ))}
      </Reanimated.View>
    </View>
  );
}

/** Slot-style digit roll for a formatted number (e.g. runway months or £ amounts). */
export function SlotMachineNumber({
  value,
  playId,
  decimals = 1,
  fontSize = 28,
  color = colors.pearl,
  fontFamily = fonts.hero,
  style,
  suffix,
  suffixMuted = false,
  text,
  durationMs = DEFAULT_ROLL_DURATION_MS,
  staggerMs = DEFAULT_DIGIT_STAGGER_MS,
  spins = DEFAULT_SPINS,
  settleSteps = 0,
  easing = DEFAULT_EASE,
  changedOnly = false,
  onSettled,
}: {
  /** When true, a new playId only rolls digit positions whose glyph changed. */
  changedOnly?: boolean;
  value?: number;
  playId: number;
  decimals?: number;
  fontSize?: number;
  color?: string;
  fontFamily?: string;
  style?: StyleProp<ViewStyle>;
  suffix?: string;
  /** Smaller, faded muted-gray suffix (e.g. `/m`) — static, not part of the digit roll. */
  suffixMuted?: boolean;
  /** When set, rendered instead of `value.toFixed(decimals)` (supports £, commas, etc.). */
  text?: string;
  durationMs?: number;
  staggerMs?: number;
  spins?: number;
  /** Subtle settle: only shift this many digit steps (e.g. 2) instead of a full spin. */
  settleSteps?: number;
  easing?: typeof DEFAULT_EASE;
  onSettled?: () => void;
}) {
  const chars = (text ?? (value ?? 0).toFixed(decimals)).split('');
  const lineHeight = Math.round(fontSize * 1.15);
  const digitSlots = chars
    .map((char, index) => ({ char, index }))
    .filter(({ char }) => char !== '.' && char !== '-' && char !== ',' && Number.isFinite(Number(char)));
  const lastDigitIndex = digitSlots[digitSlots.length - 1]?.index ?? -1;

  useEffect(() => {
    if (playId <= 0) return;
    if (digitSlots.length === 0) onSettled?.();
  }, [digitSlots.length, onSettled, playId]);

  return (
    <View style={[styles.row, style]}>
      {chars.map((char, index) => {
        if (char === '.' || char === '-' || char === ',' || char === '£') {
          return (
            <Text
              key={`s-${index}`}
              style={[styles.digit, { color, fontFamily, fontSize, height: lineHeight, lineHeight }]}
            >
              {char}
            </Text>
          );
        }
        const digit = Number(char);
        if (!Number.isFinite(digit)) {
          return (
            <Text
              key={`s-${index}`}
              style={[styles.digit, { color, fontFamily, fontSize, height: lineHeight, lineHeight }]}
            >
              {char}
            </Text>
          );
        }
        return (
          <SlotDigit
            // Stable across playId bumps so scrub/replay can roll from the current offset
            // instead of remounting (which reset the strip and hid the settle).
            key={`d-${index}`}
            changedOnly={changedOnly}
            color={color}
            delayMs={index * staggerMs}
            digit={digit}
            durationMs={durationMs}
            easing={easing}
            fontFamily={fontFamily}
            fontSize={fontSize}
            lineHeight={lineHeight}
            onComplete={index === lastDigitIndex ? onSettled : undefined}
            playId={playId}
            settleSteps={settleSteps}
            spins={spins}
          />
        );
      })}
      {suffix ? (
        <Text
          style={[
            styles.suffix,
            suffixMuted
              ? {
                  color: colors.muted,
                  fontFamily: fonts.body,
                  fontSize: Math.max(11, Math.round(fontSize * 0.38)),
                  marginLeft: 4,
                  opacity: 0.55,
                }
              : { color, fontFamily, fontSize, lineHeight },
          ]}
        >
          {suffix}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  /** Baseline so a muted period suffix sits on the number’s text line, not vertically centered. */
  row: { alignItems: 'baseline', flexDirection: 'row' },
  digitWindow: { overflow: 'hidden' },
  digit: {
    letterSpacing: -0.8,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  suffix: {
    letterSpacing: -0.8,
    marginLeft: 6,
  },
});

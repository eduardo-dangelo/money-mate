import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, {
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
const ROLL_DURATION_MS = 3500;
const DIGIT_STAGGER_MS = 180;

function SlotDigit({
  digit,
  delayMs,
  playId,
  fontSize,
  lineHeight,
  color,
  onComplete,
}: {
  digit: number;
  delayMs: number;
  playId: number;
  fontSize: number;
  lineHeight: number;
  color: string;
  onComplete?: () => void;
}) {
  const spins = 1;
  const translateY = useSharedValue(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (playId <= 0) {
      // Idle: show the final digit quietly (not a misleading 0) until visibility triggers the roll.
      translateY.value = -digit * lineHeight;
      return;
    }
    const notify = () => onCompleteRef.current?.();
    translateY.value = 0;
    translateY.value = withDelay(
      delayMs,
      withTiming(
        -(spins * 10 + digit) * lineHeight,
        {
          duration: ROLL_DURATION_MS,
          // Slow throughout with a soft settle — calmer digit cycling, not a fast whirl.
          easing: Easing.bezier(0.45, 0.02, 0.2, 1),
        },
        (finished) => {
          if (finished) runOnJS(notify)();
        },
      ),
    );
  }, [delayMs, digit, lineHeight, playId, spins, translateY]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));

  const strip: number[] = [];
  for (let spin = 0; spin <= spins; spin += 1) {
    for (const value of DIGITS) strip.push(value);
  }

  return (
    <View style={[styles.digitWindow, { height: lineHeight, width: fontSize * 0.62 }]}>
      <Reanimated.View style={style}>
        {strip.map((value, index) => (
          <Text
            key={`${value}-${index}`}
            style={[styles.digit, { color, fontSize, height: lineHeight, lineHeight }]}
          >
            {value}
          </Text>
        ))}
      </Reanimated.View>
    </View>
  );
}

/** Slot-style digit roll for a formatted number (e.g. runway months). */
export function SlotMachineNumber({
  value,
  playId,
  decimals = 1,
  fontSize = 28,
  color = colors.pearl,
  style,
  suffix,
  onSettled,
}: {
  value: number;
  playId: number;
  decimals?: number;
  fontSize?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  suffix?: string;
  onSettled?: () => void;
}) {
  const chars = value.toFixed(decimals).split('');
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
        if (char === '.' || char === '-' || char === ',') {
          return (
            <Text key={`s-${index}`} style={[styles.digit, { color, fontSize, height: lineHeight, lineHeight }]}>
              {char}
            </Text>
          );
        }
        const digit = Number(char);
        if (!Number.isFinite(digit)) {
          return (
            <Text key={`s-${index}`} style={[styles.digit, { color, fontSize, height: lineHeight, lineHeight }]}>
              {char}
            </Text>
          );
        }
        return (
          <SlotDigit
            key={`d-${index}-${playId}`}
            color={color}
            delayMs={index * DIGIT_STAGGER_MS}
            digit={digit}
            fontSize={fontSize}
            lineHeight={lineHeight}
            onComplete={index === lastDigitIndex ? onSettled : undefined}
            playId={playId}
          />
        );
      })}
      {suffix ? (
        <Text style={[styles.suffix, { color, fontSize, lineHeight }]}>{suffix}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'flex-end', flexDirection: 'row' },
  digitWindow: { overflow: 'hidden' },
  digit: {
    fontFamily: fonts.hero,
    letterSpacing: -0.8,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  suffix: {
    fontFamily: fonts.hero,
    letterSpacing: -0.8,
    marginLeft: 6,
  },
});

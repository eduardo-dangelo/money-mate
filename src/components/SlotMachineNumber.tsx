import { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { fonts } from '../theme/fonts';
import { colors } from '../theme/tokens';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

function SlotDigit({
  digit,
  delayMs,
  playId,
  fontSize,
  lineHeight,
  color,
}: {
  digit: number;
  delayMs: number;
  playId: number;
  fontSize: number;
  lineHeight: number;
  color: string;
}) {
  const spins = 1;
  const translateY = useSharedValue(0);

  useEffect(() => {
    if (playId <= 0) {
      translateY.value = 0;
      return;
    }
    translateY.value = 0;
    translateY.value = withDelay(
      delayMs,
      withTiming(-(spins * 10 + digit) * lineHeight, {
        duration: 3500,
        // Slow throughout with a soft settle — calmer digit cycling, not a fast whirl.
        easing: Easing.bezier(0.45, 0.02, 0.2, 1),
      }),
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
}: {
  value: number;
  playId: number;
  decimals?: number;
  fontSize?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  suffix?: string;
}) {
  const chars = value.toFixed(decimals).split('');
  const lineHeight = Math.round(fontSize * 1.15);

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
            delayMs={index * 180}
            digit={digit}
            fontSize={fontSize}
            lineHeight={lineHeight}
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

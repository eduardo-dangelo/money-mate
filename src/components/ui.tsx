import { Ionicons } from '@expo/vector-icons';
import { type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { formatGBP } from '../domain/money';
import { fonts } from '../theme/fonts';
import { colors, radii } from '../theme/tokens';

const PRESS_HIGHLIGHT_MS = 180;
const PRESS_HIGHLIGHT_EASE = Easing.inOut(Easing.quad);
const PRESS_HIGHLIGHT_CLEAR = 'rgba(196, 181, 253, 0)';

export function AppMark({ size = 36 }: { size?: number }) {
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size * 0.28 }]}>
      <Text style={[styles.markText, { fontSize: size * 0.58 }]}>M</Text>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function HighlightPressable({
  children,
  disabled,
  onPressIn,
  onPressOut,
  style,
  ...rest
}: PressableProps) {
  const highlight = useSharedValue(0);
  const highlightStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(highlight.value, [0, 1], [PRESS_HIGHLIGHT_CLEAR, colors.pressed]),
    borderRadius: 0,
  }));

  return (
    <Pressable
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        if (!disabled) {
          highlight.set(withTiming(1, { duration: PRESS_HIGHLIGHT_MS, easing: PRESS_HIGHLIGHT_EASE }));
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        highlight.set(withTiming(0, { duration: PRESS_HIGHLIGHT_MS, easing: PRESS_HIGHLIGHT_EASE }));
        onPressOut?.(event);
      }}
      style={style}
    >
      <Animated.View pointerEvents="none" style={[styles.pressHighlight, highlightStyle]} />
      {children as ReactNode}
    </Pressable>
  );
}

export function Money({ amount, size = 16, color = colors.pearl, weight = 'semibold' }: { amount: number; size?: number; color?: string; weight?: 'hero' | 'display' | 'semibold' | 'medium' }) {
  const family = weight === 'hero' ? fonts.hero : weight === 'display' ? fonts.display : weight === 'medium' ? fonts.medium : fonts.semibold;
  return (
    <Text style={{ color, fontFamily: family, fontSize: size, letterSpacing: size * -0.03, fontVariant: ['tabular-nums'] }}>
      {formatGBP(Math.abs(amount))}
    </Text>
  );
}

export function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.primary, disabled && styles.disabled]}>
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function Toggle({ value, onValueChange }: { value: boolean; onValueChange: (next: boolean) => void }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      style={[styles.toggle, { backgroundColor: value ? colors.mint : '#2C2840', alignItems: value ? 'flex-end' : 'flex-start' }]}
    >
      <View style={styles.knob} />
    </Pressable>
  );
}

export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  const { height } = useWindowDimensions();
  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={visible}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.sheetRoot}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.backdrop} />
        <View style={[styles.sheet, { maxHeight: Math.round(height * 0.52) }]}>
          <ScrollView
            bounces={false}
            contentContainerStyle={styles.sheetBody}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function IconBubble({ name, tint }: { name: keyof typeof Ionicons.glyphMap; tint?: string }) {
  return (
    <View style={styles.bubble}>
      <Ionicons color={tint ?? colors.lavender} name={name} size={18} />
    </View>
  );
}

export function InitialsBubble({ label, tint }: { label: string; tint?: string }) {
  const initials = label
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View style={styles.bubble}>
      <Text style={[styles.bubbleText, tint ? { color: tint } : null]}>{initials || '?'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignItems: 'center',
    backgroundColor: colors.violet,
    justifyContent: 'center',
  },
  markText: {
    color: colors.pearl,
    fontFamily: fonts.hero,
    letterSpacing: -0.8,
  },
  pressHighlight: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    borderRadius: 0,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.hairline,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: 16,
  },
  primary: {
    alignItems: 'center',
    backgroundColor: colors.violet,
    borderRadius: radii.pill,
    elevation: 8,
    paddingVertical: 16,
    shadowColor: colors.violet,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
  },
  disabled: { opacity: 0.45 },
  primaryText: {
    color: colors.pearl,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  toggle: {
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    padding: 3,
    width: 52,
  },
  knob: {
    backgroundColor: colors.pearl,
    borderRadius: 13,
    height: 26,
    width: 26,
  },
  sheetRoot: {
    flex: 1,
  },
  backdrop: {
    backgroundColor: 'rgba(8, 6, 14, 0.62)',
    flex: 1,
  },
  sheet: {
    backgroundColor: '#14121F',
    borderColor: colors.hairline,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
  },
  sheetBody: {
    gap: 8,
    paddingBottom: 4,
  },
  bubble: {
    alignItems: 'center',
    backgroundColor: colors.inset,
    borderRadius: 14,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  bubbleText: {
    color: colors.lavender,
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
});

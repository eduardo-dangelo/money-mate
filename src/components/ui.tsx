import { Ionicons } from '@expo/vector-icons';
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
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

export function toGrayscale(color: string): string {
  const value = color.trim();
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 1;
  if (value.startsWith('#')) {
    const raw = value.slice(1);
    if (raw.length === 3) {
      r = parseInt(raw[0] + raw[0], 16);
      g = parseInt(raw[1] + raw[1], 16);
      b = parseInt(raw[2] + raw[2], 16);
    } else if (raw.length === 6 || raw.length === 8) {
      r = parseInt(raw.slice(0, 2), 16);
      g = parseInt(raw.slice(2, 4), 16);
      b = parseInt(raw.slice(4, 6), 16);
      if (raw.length === 8) a = parseInt(raw.slice(6, 8), 16) / 255;
    } else {
      return colors.muted;
    }
  } else {
    const match = value.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    if (!match) return colors.muted;
    r = Number(match[1]);
    g = Number(match[2]);
    b = Number(match[3]);
    a = match[4] == null ? 1 : Number(match[4]);
  }
  const gray = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
  if (a < 1) return `rgba(${gray}, ${gray}, ${gray}, ${a})`;
  const hex = gray.toString(16).padStart(2, '0');
  return `#${hex}${hex}${hex}`;
}

function desaturateIcons(node: ReactNode): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;
    if (child.type === Ionicons) {
      const color = (child.props as { color?: string }).color;
      return cloneElement(child as ReactElement<{ color?: string }>, {
        color: toGrayscale(typeof color === 'string' ? color : colors.lavender),
      });
    }
    if (
      child.type === IconBubble ||
      child.type === InitialsBubble ||
      typeof (child.props as { provider?: unknown }).provider === 'string' ||
      typeof (child.props as { item?: { kind?: unknown } }).item?.kind === 'string'
    ) {
      return cloneElement(child as ReactElement<{ muted?: boolean }>, { muted: true });
    }
    const nested = (child.props as { children?: ReactNode }).children;
    if (nested == null) return child;
    return cloneElement(child as ReactElement<{ children?: ReactNode }>, { children: desaturateIcons(nested) });
  });
}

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

function pressableBorderRadius(style: PressableProps['style']): number | undefined {
  if (typeof style === 'function') return undefined;
  const flat = StyleSheet.flatten(style);
  return typeof flat?.borderRadius === 'number' ? flat.borderRadius : undefined;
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
  const radius = pressableBorderRadius(style);
  const highlightStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(highlight.value, [0, 1], [PRESS_HIGHLIGHT_CLEAR, colors.pressed]),
    borderRadius: radius ?? 0,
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
      style={(state) => [
        radius != null ? { borderRadius: radius, overflow: 'hidden' as const } : null,
        typeof style === 'function' ? style(state) : style,
      ]}
    >
      <Animated.View pointerEvents="none" style={[styles.pressHighlight, highlightStyle]} />
      {disabled ? desaturateIcons(children as ReactNode) : (children as ReactNode)}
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

export function IconBubble({
  muted,
  name,
  tint,
}: {
  muted?: boolean;
  name: keyof typeof Ionicons.glyphMap;
  tint?: string;
}) {
  const color = tint ?? colors.lavender;
  return (
    <View style={styles.bubble}>
      <Ionicons color={muted ? toGrayscale(color) : color} name={name} size={18} />
    </View>
  );
}

export function InitialsBubble({ label, muted, tint }: { label: string; muted?: boolean; tint?: string }) {
  const initials = label
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View style={styles.bubble}>
      <Text style={[styles.bubbleText, tint ? { color: tint } : null, muted ? { color: toGrayscale(tint ?? colors.lavender) } : null]}>
        {initials || '?'}
      </Text>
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
  },
  titleIconButton: {
    alignItems: 'center',
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 32,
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

export const titleIconButtonStyle = styles.titleIconButton;

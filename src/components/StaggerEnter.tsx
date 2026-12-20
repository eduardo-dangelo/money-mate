import { Children, createContext, isValidElement, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  ScrollView,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

const DURATION_MS = 400;
const STAGGER_MS = 80;
const RISE_Y = 12;
/** Fraction of a card's height that must be on screen before it animates in. */
const REVEAL_THRESHOLD = 0.01;

type RevealCheck = () => void;
type RevealRegistry = { register: (check: RevealCheck) => () => void };

const RevealContext = createContext<RevealRegistry | null>(null);

let lastRevealStartMs = 0;

/** Cards revealed in the same moment start 80ms apart, in the order they were checked. */
function nextRevealDelay() {
  const now = Date.now();
  const start = Math.max(now, lastRevealStartMs + STAGGER_MS);
  lastRevealStartMs = start;
  return start - now;
}

/** Mount-time card entrance (for content that appears on tap, already on screen). */
export function cardEntering(index = 0) {
  return FadeInDown.duration(DURATION_MS)
    .delay(index * STAGGER_MS)
    .withInitialValues({ opacity: 0, translateY: RISE_Y });
}

/** ScrollView that re-checks every `Reveal` inside it as the user scrolls. */
export function RevealScrollView({ onScroll, scrollEventThrottle = 32, ...props }: ScrollViewProps) {
  const checksRef = useRef(new Set<RevealCheck>());
  const registry = useMemo<RevealRegistry>(
    () => ({
      register: (check) => {
        checksRef.current.add(check);
        return () => {
          checksRef.current.delete(check);
        };
      },
    }),
    [],
  );
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      checksRef.current.forEach((check) => check());
      onScroll?.(event);
    },
    [onScroll],
  );

  return (
    <RevealContext.Provider value={registry}>
      <ScrollView {...props} onScroll={handleScroll} scrollEventThrottle={scrollEventThrottle} />
    </RevealContext.Provider>
  );
}

/** Fades/rises its children in each time ≥1% enters the window; resets once offscreen. */
export function Reveal({
  children,
  onReveal,
  style,
}: {
  children: ReactNode;
  onReveal?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const registry = useContext(RevealContext);
  const { height: windowHeight } = useWindowDimensions();
  const frameRef = useRef<View>(null);
  const visibleRef = useRef(false);
  const progress = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * RISE_Y }],
  }));

  const check = useCallback(() => {
    frameRef.current?.measureInWindow((_x, y, _width, height) => {
      if (height <= 0) return;
      const visibleHeight = Math.min(windowHeight, y + height) - Math.max(0, y);
      if (visibleHeight / height >= REVEAL_THRESHOLD) {
        if (visibleRef.current) return;
        visibleRef.current = true;
        const delay = nextRevealDelay();
        progress.set(withDelay(delay, withTiming(1, { duration: DURATION_MS })));
        if (onReveal) setTimeout(onReveal, delay);
      } else if (visibleHeight <= 0 && visibleRef.current) {
        visibleRef.current = false;
        progress.set(0);
      }
    });
  }, [onReveal, progress, windowHeight]);

  useEffect(() => {
    const unregister = registry?.register(check);
    const frame = requestAnimationFrame(check);
    return () => {
      unregister?.();
      cancelAnimationFrame(frame);
    };
  }, [check, registry]);

  return (
    <View collapsable={false} onLayout={check} ref={frameRef}>
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </View>
  );
}

/** Each child reveals on scroll-into-view; simultaneous reveals cascade 80ms apart. */
export function StaggerEnter({ children }: { children: ReactNode }) {
  return Children.toArray(children).map((child, index) => (
    <Reveal key={isValidElement(child) && child.key != null ? String(child.key) : `stagger-${index}`}>{child}</Reveal>
  ));
}

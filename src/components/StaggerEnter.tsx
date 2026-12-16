import { Children, isValidElement, type ReactNode } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';

const DURATION_MS = 400;
const STAGGER_MS = 80;
const RISE_Y = 12;

/** Cascading enter: each child fades/rises with delay = index * 80ms. */
export function StaggerEnter({ children }: { children: ReactNode }) {
  return Children.toArray(children).map((child, index) => (
    <Animated.View
      key={isValidElement(child) && child.key != null ? String(child.key) : `stagger-${index}`}
      entering={FadeInDown.duration(DURATION_MS)
        .delay(index * STAGGER_MS)
        .withInitialValues({ opacity: 0, translateY: RISE_Y })}
    >
      {child}
    </Animated.View>
  ));
}

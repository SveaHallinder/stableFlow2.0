import React from 'react';
import { Platform } from 'react-native';
import Animated, {
  BaseAnimationBuilder, Easing, FadeIn, FadeOut, LinearTransition, withTiming, type LayoutAnimationFunction,
} from 'react-native-reanimated';
import { useReducedMotion } from './Motion';

// Native rows adopt the final layout immediately. Only their visual offset
// changes, leaving wrapping text and interactive controls at their real size.
const moveRow: LayoutAnimationFunction = values => {
  'worklet';
  return {
    initialValues: { transform: [{ translateY: values.currentOriginY - values.targetOriginY }] },
    animations: { transform: [{ translateY: withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) }) }] },
  };
};

class RowTransition extends BaseAnimationBuilder {
  build = () => moveRow;
}

// Reanimated's web layout preset uses CSS transforms for the same transition.
const movement = Platform.OS === 'web' ? LinearTransition.duration(200).easing(Easing.out(Easing.cubic)) : new RowTransition();
const exit = FadeOut.duration(160);
const entries = Array.from({ length: 5 }, (_, i) => FadeIn.duration(200).delay(i * 30));

export function useRowMovement() {
  return useReducedMotion() ? undefined : movement;
}

export function ListRowMotion({ children, index, virtualized }: React.PropsWithChildren<{ index: number; virtualized?: boolean }>) {
  const layout = useRowMovement();
  return (
    <Animated.View
      entering={layout ? entries[index] : undefined}
      exiting={layout ? exit : undefined}
      layout={virtualized ? undefined : layout}
    >
      {children}
    </Animated.View>
  );
}

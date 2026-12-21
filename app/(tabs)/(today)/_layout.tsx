import { stackLayout } from '@/components/StackTransition';
import { Stack } from 'expo-router';
import React from 'react';
import { useReducedMotion } from '@/components/Motion';

/**
 * Idag-stack ((today) group): keeps the bottom tab bar visible on daily
 * sub-screens and enables the native iOS edge swipe-back gesture.
 * Group name is omitted from URLs so /horses/:id, /paddocks, etc. stay stable.
 */
export default function TodayStackLayout() {
  const reduced = useReducedMotion();
  return (
    <Stack
      screenLayout={stackLayout}
      screenOptions={{
        headerShown: false,
        animation: reduced ? 'none' : 'slide_from_right',
        animationDuration: 220,
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="search/index" />
      <Stack.Screen name="horses/[id]" />
      <Stack.Screen name="paddocks/index" />
      <Stack.Screen name="members/index" />
      <Stack.Screen name="members/[id]" />
      <Stack.Screen name="contacts/index" />
    </Stack>
  );
}

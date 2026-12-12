import { Stack } from 'expo-router';
import React from 'react';

/** Hästar-stack so drill-ins keep the tab bar and support swipe-back. */
export default function HorsesStackLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
      }}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}

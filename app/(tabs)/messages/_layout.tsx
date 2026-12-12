import { Stack } from 'expo-router';
import React from 'react';

/** Chatt-stack: list stays in tabs; thread screens remain outside for keyboard UX. */
export default function MessagesStackLayout() {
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
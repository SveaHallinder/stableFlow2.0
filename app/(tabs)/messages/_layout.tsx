import { useStackOptions } from '@/components/StackTransition';
import { Stack } from 'expo-router';
import React from 'react';

/** Chatt-stack: list stays in tabs; thread screens remain outside for keyboard UX. */
export default function MessagesStackLayout() {
  const options = useStackOptions();
  return (
    <Stack
      screenOptions={options}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}
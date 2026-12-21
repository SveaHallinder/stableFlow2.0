import { useStackOptions } from '@/components/StackTransition';
import { Stack } from 'expo-router';
import React from 'react';

/** Hästar-stack so drill-ins keep the tab bar and support swipe-back. */
export default function HorsesStackLayout() {
  const options = useStackOptions();
  return (
    <Stack
      screenOptions={options}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}

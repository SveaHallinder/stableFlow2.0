import { stackLayout, useStackOptions } from '@/components/StackTransition';
import { Stack } from 'expo-router';
import React from 'react';

/**
 * Idag-stack ((today) group): keeps the bottom tab bar visible on daily
 * sub-screens and enables the native iOS edge swipe-back gesture.
 * Group name is omitted from URLs so /horses/:id, /paddocks, etc. stay stable.
 */
export default function TodayStackLayout() {
  const options = useStackOptions();
  return (
    <Stack
      screenLayout={stackLayout}
      screenOptions={options}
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

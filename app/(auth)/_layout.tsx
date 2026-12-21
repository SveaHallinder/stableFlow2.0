import { stackLayout, useStackOptions } from '@/components/StackTransition';
import React from 'react';
import { Stack } from 'expo-router';
import { useAuth } from '@/context/AuthContext';

export default function AuthLayout() {
  const options = useStackOptions();
  const { loading } = useAuth();

  if (loading) {
    return null;
  }

  return (
    <Stack screenLayout={stackLayout} screenOptions={options}>
      <Stack.Screen name="login"  />
    </Stack>
  );
}

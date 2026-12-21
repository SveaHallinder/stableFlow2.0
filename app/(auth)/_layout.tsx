import { stackLayout } from '@/components/StackTransition';
import React from 'react';
import { useReducedMotion } from '@/components/Motion';
import { Stack } from 'expo-router';
import { useAuth } from '@/context/AuthContext';

export default function AuthLayout() {
  const reduced = useReducedMotion();
  const { loading } = useAuth();

  if (loading) {
    return null;
  }

  return (
    <Stack screenLayout={stackLayout} screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'slide_from_right', animationDuration: 220 }}>
      <Stack.Screen name="login" options={{ statusBarStyle: 'dark' }} />
    </Stack>
  );
}

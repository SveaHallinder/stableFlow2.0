import React from 'react';
import type { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { theme } from '@/components/theme';

export type AppIconName =
  | 'home'
  | 'horse'
  | 'calendar'
  | 'feed'
  | 'chat'
  | 'stable'
  | 'menu'
  | 'profile'
  | 'members'
  | 'contacts'
  | 'paddocks';

type AppIconProps = {
  name: AppIconName;
  size?: number;
  color?: ColorValue;
  focused?: boolean;
};

const symbols = {
  home: ['home-outline', 'home'],
  calendar: ['calendar-outline', 'calendar'],
  feed: ['newspaper-outline', 'newspaper'],
  chat: ['chatbubble-ellipses-outline', 'chatbubble-ellipses'],
  stable: ['business-outline', 'business'],
  menu: ['grid-outline', 'grid'],
  profile: ['person-outline', 'person'],
  members: ['people-outline', 'people'],
  contacts: ['call-outline', 'call'],
  paddocks: ['map-outline', 'map'],
} as const;

export function AppIcon({ name, size = 22, color = theme.colors.primaryText, focused = false }: AppIconProps) {
  if (name === 'horse') {
    // Solid glyph when active, outlined variant when idle — matches other tabs.
    return (
      <MaterialCommunityIcons
        name={focused ? 'horse' : 'horse-variant'}
        size={size}
        color={color}
      />
    );
  }
  return <Ionicons name={symbols[name][focused ? 1 : 0]} size={size} color={color} />;
}

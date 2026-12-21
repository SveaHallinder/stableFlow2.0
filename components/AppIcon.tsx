import React from 'react';
import { View, type ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import FilledHorse from '@/assets/images/figma/horse-filled.svg';
import HorseIcon from '@/assets/images/figma/profile-horse.svg';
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
    const Horse = focused ? FilledHorse : HorseIcon;
    return (
      <View accessible={false} style={{ width: size, height: size, opacity: 1 }}>
        <Horse color={color} width={size} height={size} preserveAspectRatio="xMidYMid meet" />
      </View>
    );
  }
  return <Ionicons name={symbols[name][focused ? 1 : 0]} size={size} color={color} />;
}

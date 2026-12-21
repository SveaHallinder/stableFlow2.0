import { useSoftScreen } from '@/design/softUI';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { theme } from '@/components/theme';
import { useMoreMenuOptional } from '@/components/MoreMenu';

/**
 * Legacy `/menu` route — opens the Mer bottom sheet and returns to Idag.
 * Keeps old deep links and fallbacks from breaking.
 */
export default function MenuRedirectScreen() {
  const { styles } = useSoftScreen(baseStyles);
  const moreMenu = useMoreMenuOptional();

  React.useEffect(() => {
    moreMenu?.open();
  }, [moreMenu]);

  return (
    <View style={styles.page}>
      <ActivityIndicator color={theme.colors.primary} />
      <Redirect href="/" />
    </View>
  );
}

const baseStyles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
  },
});

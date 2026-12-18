import { Tabs } from 'expo-router';
import { View, Text, StyleSheet } from 'react-native';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

function TabIcon({ name, focused }: { name: string; focused: boolean }) {
  const icons: Record<string, string> = {
    home: '🏠',
    learn: '📚',
    review: '🔄',
    profile: '👤',
  };

  return (
    <View style={styles.iconContainer}>
      <Text style={[styles.icon, focused && styles.iconFocused]}>
        {icons[name] || '•'}
      </Text>
    </View>
  );
}

export default function TabLayout() {
  // On wide windows (iPhone Duo unfolded, tablets, landscape) the tabs become a
  // side rail. Apple's iPhone Duo guidance moves bars vertical on the inner
  // display, and a rail frees vertical space for study cards. The library
  // handles the rail's safe-area insets itself, so it must not receive the
  // bottom bar's fixed height/padding.
  const { railVisible } = useResponsiveLayout();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: railVisible ? 'left' : 'bottom',
        // Labels beside the icons would make the sidebar 360pt wide, leaving
        // ~309pt of content on the Duo's 669pt inner display. A compact rail
        // needs labels below the icons, which the library only allows with the
        // 'material' variant in sidebar mode (the 'uikit' one throws).
        tabBarVariant: railVisible ? 'material' : 'uikit',
        tabBarLabelPosition: railVisible ? 'below-icon' : undefined,
        tabBarStyle: railVisible ? styles.tabRail : styles.tabBar,
        tabBarActiveTintColor: '#4F46E5',
        tabBarInactiveTintColor: '#9CA3AF',
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
          tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="learn"
        options={{
          title: 'Aprender',
          tabBarIcon: ({ focused }) => <TabIcon name="learn" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="review"
        options={{
          title: 'Repasar',
          tabBarIcon: ({ focused }) => <TabIcon name="review" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Perfil',
          tabBarIcon: ({ focused }) => <TabIcon name="profile" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    height: 85,
    paddingTop: 8,
    paddingBottom: 28,
  },
  tabRail: {
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderRightColor: '#F3F4F6',
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontSize: 24,
    opacity: 0.6,
  },
  iconFocused: {
    opacity: 1,
  },
});

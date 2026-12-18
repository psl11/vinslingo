import { NativeTabs } from 'expo-router/native-tabs';

// System tab bar (UITabBarController on iOS, Material bottom navigation on
// Android) instead of a JS-drawn one. On the iPhone Duo the system decides where
// the bar goes: when built with the iOS 27.1 SDK it moves into the vertical rail
// below the status bar on the trailing edge (Apple's iPhone Duo guidance). A JS
// bar can't follow that move, and the previous left-hand rail sat on the
// opposite side from the system rail.
//
// Content insets: on iOS the tab screens' ScrollViews use
// contentInsetAdjustmentBehavior="automatic", so UIKit adds the status bar and
// the tab bar to their top/bottom insets; on Android expo-router wraps each
// screen in a bottom-edge SafeAreaView. See headerTop in lib/utils/layout.ts.
export default function TabLayout() {
  return (
    <NativeTabs tintColor="#4F46E5">
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Inicio</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="learn">
        <NativeTabs.Trigger.Label>Aprender</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'book', selected: 'book.fill' }} md="menu_book" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="review">
        <NativeTabs.Trigger.Label>Repasar</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="arrow.triangle.2.circlepath" md="autorenew" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>Perfil</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person', selected: 'person.fill' }} md="person" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

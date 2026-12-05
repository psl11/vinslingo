import * as Notifications from 'expo-notifications';
import { SchedulableTriggerInputTypes } from 'expo-notifications';
import { Platform } from 'react-native';
import { parseReminderTime } from '../utils/time';

// Local scheduled reminders only — no push tokens, so this works in Expo Go.
const ANDROID_CHANNEL_ID = 'study-reminders';

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'Recordatorios de estudio',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

export async function requestNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

export async function cancelDailyReminder(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export async function scheduleDailyReminder(time: string): Promise<boolean> {
  const granted = await requestNotificationPermission();
  if (!granted) return false;

  await ensureAndroidChannel();
  // Cancel first so repeated syncs can't stack duplicate reminders.
  await Notifications.cancelAllScheduledNotificationsAsync();

  const { hour, minute } = parseReminderTime(time);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: '¡Hora de practicar inglés! 📚',
      body: 'Unos minutos hoy mantienen tu racha viva.',
    },
    trigger: {
      type: SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: ANDROID_CHANNEL_ID,
    },
  });
  return true;
}

/**
 * Keep the OS-level schedule in sync with the user's settings. Called on app
 * start (so the reminder survives reboots/reinstalls) and whenever the
 * notification toggle or reminder time changes.
 * Returns false if reminders were requested but the OS denied permission.
 */
export async function syncDailyReminder(enabled: boolean, time: string): Promise<boolean> {
  try {
    if (!enabled) {
      await cancelDailyReminder();
      return true;
    }
    return await scheduleDailyReminder(time);
  } catch (error) {
    console.error('Error syncing daily reminder:', error);
    return false;
  }
}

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

export interface SyncReminderOptions {
  /**
   * Whether it's OK to show the OS permission dialog. Startup passes false:
   * `notificationsEnabled` defaults to true, so prompting there would ask for
   * notification permission on the very first launch, before the user has seen
   * the app — the surest way to get it denied. Only an explicit opt-in in
   * Settings prompts.
   */
  prompt?: boolean;
}

// Serialize syncs. Each sync is cancel-then-schedule, so two overlapping runs
// could interleave as cancel/cancel/schedule/schedule and leave DUPLICATE
// reminders. Chaining them makes that impossible.
let syncChain: Promise<boolean> = Promise.resolve(true);

/**
 * Make the OS schedule match the user's settings.
 * Returns false when reminders are on but permission is missing.
 */
export function syncDailyReminder(
  enabled: boolean,
  time: string,
  options: SyncReminderOptions = {}
): Promise<boolean> {
  syncChain = syncChain.catch(() => false).then(() => runSync(enabled, time, options));
  return syncChain;
}

async function runSync(
  enabled: boolean,
  time: string,
  options: SyncReminderOptions = {}
): Promise<boolean> {
  try {
    if (!enabled) {
      await cancelDailyReminder();
      return true;
    }

    const granted = options.prompt
      ? await requestNotificationPermission()
      : (await Notifications.getPermissionsAsync()).granted;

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
  } catch (error) {
    console.error('Error syncing daily reminder:', error);
    return false;
  }
}


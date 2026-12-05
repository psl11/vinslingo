// Small time helpers, kept free of React Native / Expo imports so they can be
// unit-tested in plain Node.

/** Parse a stored "HH:MM" setting, falling back to 09:00 on anything odd. */
export function parseReminderTime(time: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec((time ?? '').trim());
  if (!match) return { hour: 9, minute: 0 };
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return { hour: 9, minute: 0 };
  return { hour, minute };
}

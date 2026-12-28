import { supabase } from '../supabase';
import { useUserStore } from '../../stores/useUserStore';
import { latestDateString, localDateString, visibleStreak } from './progressLogic';

/**
 * Racha del servidor lista para enseñar, contando también lo estudiado en otros
 * dispositivos. Guarda en el store el último día estudiado según el servidor:
 * el del dispositivo está vacío en uno nuevo, y Inicio ponía la racha a 0.
 *
 * Si no se puede consultar la última sesión se devuelve la racha tal cual: mejor
 * enseñar la última conocida que un 0 que parece pérdida de datos.
 */
export async function resolveServerStreak(userId: string, serverStreak: number): Promise<number> {
  const { data, error } = await supabase
    .from('study_sessions')
    .select('ended_at')
    .eq('user_id', userId)
    .order('ended_at', { ascending: false })
    .limit(1);
  if (error) return serverStreak;

  const endedAt = data?.[0]?.ended_at;
  const remoteDate = endedAt ? localDateString(new Date(endedAt)) : null;
  const store = useUserStore.getState();
  store.setRemoteLastStudyDate(remoteDate);
  return visibleStreak(serverStreak, latestDateString(store.lastStudyDate, remoteDate));
}

/** Corrige la racha del store con lo estudiado en otros dispositivos. No lanza. */
export async function refreshVisibleStreak(userId: string, serverStreak: number): Promise<void> {
  const before = useUserStore.getState().lastStudyDate;
  try {
    const currentStreak = await resolveServerStreak(userId, serverStreak);
    const store = useUserStore.getState();
    // Si mientras tanto ha estudiado aquí, la racha local ya es más actual.
    if (store.lastStudyDate === before) store.updateProfile({ currentStreak });
  } catch (err) {
    console.log('No se pudo comprobar la racha:', err);
  }
}

import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// Fail with an actionable message instead of the cryptic "supabaseUrl is
// required" that createClient throws. These are inlined at build time, so a
// missing .env surfaces here on the very first import — which is exactly what
// happens on a fresh checkout.
if (!supabaseUrl || !supabaseAnonKey) {
  const missing = [
    !supabaseUrl && 'EXPO_PUBLIC_SUPABASE_URL',
    !supabaseAnonKey && 'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  ]
    .filter(Boolean)
    .join(', ');

  throw new Error(
    `[VinsLingo] Configuración de Supabase incompleta: falta ${missing}.\n` +
      'Copia .env.example a .env, rellena tus credenciales (Supabase → ' +
      'Project Settings → API) y reinicia Expo limpiando la caché:\n' +
      '  npx expo start -c'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

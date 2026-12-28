import { router } from 'expo-router';

/**
 * Volver. Si no hay pantalla anterior va a Inicio: pasa cuando la app se recarga en
 * una pantalla interior (iOS descarta las web apps en segundo plano y las recarga
 * donde estaban), y ahí router.back() no hace nada y dejaba al usuario atrapado.
 */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}

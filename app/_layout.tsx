import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useRef } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, AppState } from 'react-native';
import * as Network from 'expo-network';
import { getDatabase } from '../lib/database/client';
import { syncVocabularyIfStale, getLocalVocabularyCount } from '../lib/services/vocabularyService';
import { syncUserProgress } from '../lib/services/syncService';
import { getPendingSyncItems } from '../lib/database/queries';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { useSyncStore } from '../stores/useSyncStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { syncDailyReminder } from '../lib/services/notificationService';

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
}

function RootLayoutNav() {
  const [isInitializing, setIsInitializing] = useState(true);
  const [initStatus, setInitStatus] = useState('Iniciando...');
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  const { setOnlineStatus } = useSyncStore();
  const notificationsEnabled = useSettingsStore((st) => st.notificationsEnabled);
  const reminderTime = useSettingsStore((st) => st.reminderTime);
  const appState = useRef(AppState.currentState);

  // Initialize database and sync vocabulary
  useEffect(() => {
    async function initialize() {
      try {
        setInitStatus('Preparando base de datos...');
        await getDatabase();
        
        const localCount = await getLocalVocabularyCount();
        
        // Verificar conexión a internet
        const networkState = await Network.getNetworkStateAsync();
        const isConnected = !!(networkState.isConnected && networkState.isInternetReachable);
        setOnlineStatus(isConnected);
        
        if (isConnected) {
          // Remote sync is best-effort: the local DB is already usable, so a
          // Supabase failure (bad key, RLS, captive wifi) must not turn into a
          // blanket "Error al inicializar" when we have local data to study.
          try {
            // Sincronizar solo si el vocabulario local está vacío o caducado
            // (ver syncVocabularyIfStale): antes se re-descargaban las ~2800
            // palabras en cada arranque, retrasando el splash sin necesidad.
            setInitStatus(localCount === 0 ? 'Descargando vocabulario...' : 'Actualizando vocabulario...');
            await syncVocabularyIfStale();

            // Also sync any pending offline changes
            const pendingItems = await getPendingSyncItems();
            if (pendingItems.length > 0) {
              setInitStatus('Sincronizando cambios pendientes...');
              await syncUserProgress();
            }
          } catch (syncError) {
            console.error('Remote sync failed, continuing with local data:', syncError);
            if (localCount === 0) {
              setInitStatus('No se pudo descargar el vocabulario. Revisa tu conexión y tus credenciales de Supabase.');
              await new Promise((resolve) => setTimeout(resolve, 2500));
            }
          }
        } else if (localCount === 0) {
          // Sin conexión y sin datos locales
          setInitStatus('Sin conexión. Necesitas internet para la primera descarga.');
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
        
        setIsInitializing(false);
      } catch (error) {
        console.error('Initialization error:', error);
        setInitStatus('Error al inicializar');
        setTimeout(() => setIsInitializing(false), 2000);
      }
    }
    
    initialize();
  }, []);

  // Keep the daily reminder in sync with settings. Runs on start so the OS
  // schedule survives reboots/reinstalls and any change made while offline.
  useEffect(() => {
    if (isInitializing) return;
    syncDailyReminder(notificationsEnabled, reminderTime);
  }, [isInitializing, notificationsEnabled, reminderTime]);

  // Sync pending changes when app comes to foreground
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextAppState) => {
      if (appState.current?.match(/inactive|background/) && nextAppState === 'active') {
        // App came to foreground — check network and sync pending
        try {
          const networkState = await Network.getNetworkStateAsync();
          const isConnected = !!(networkState.isConnected && networkState.isInternetReachable);
          setOnlineStatus(isConnected);
          
          if (isConnected) {
            const pendingItems = await getPendingSyncItems();
            if (pendingItems.length > 0) {
              console.log(`📤 App foregrounded with ${pendingItems.length} pending changes, syncing...`);
              await syncUserProgress();
            }
          }
        } catch (error) {
          console.error('Foreground sync error:', error);
        }
      }
      appState.current = nextAppState;
    });

    return () => subscription.remove();
  }, []);

  // Handle auth navigation
  useEffect(() => {
    if (isInitializing || authLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!isAuthenticated && !inAuthGroup) {
      // Redirect to sign-in if not authenticated
      router.replace('/(auth)/sign-in');
    } else if (isAuthenticated && inAuthGroup) {
      // Redirect to home if authenticated but on auth screen
      router.replace('/(tabs)');
    }
  }, [isAuthenticated, segments, isInitializing, authLoading]);

  if (isInitializing || authLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.logo}>📚</Text>
        <Text style={styles.appName}>VinsLingo</Text>
        <ActivityIndicator size="large" color="#4F46E5" style={styles.spinner} />
        <Text style={styles.status}>{initStatus}</Text>
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen 
          name="study/[id]" 
          options={{ 
            headerShown: false,
            presentation: 'fullScreenModal',
          }} 
        />
        <Stack.Screen 
          name="search" 
          options={{ 
            headerShown: false,
            presentation: 'modal',
          }} 
        />
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
  },
  logo: {
    fontSize: 64,
    marginBottom: 16,
  },
  appName: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 24,
  },
  spinner: {
    marginBottom: 16,
  },
  status: {
    fontSize: 14,
    color: '#6B7280',
  },
});

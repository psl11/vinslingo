import { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useUserStore } from '../../stores/useUserStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { useAuth } from '../../hooks/useAuth';
import { Card } from '../../components/ui/Card';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { requestNotificationPermission } from '../../lib/services/notificationService';

interface UserProgress {
  totalXp: number;
  wordsStudied: number;
  wordsLearning: number;
  wordsMastered: number;
  currentStreak: number;
  longestStreak: number;
  accuracy: number;
  todayCards: number;
}

const REMINDER_TIMES = ['08:00', '14:00', '18:00', '21:00'];
const NEW_CARD_LIMITS = [5, 10, 20, 0];

export default function ProfileScreen() {
  const { contentMaxWidth, padLeft, padRight, headerTop } = useResponsiveLayout();
  const { profile, getCurrentLevel, setProfile } = useUserStore();
  const { user, signOut } = useAuth();
  const { 
    dailyGoalMinutes, 
    notificationsEnabled, 
    soundEnabled, 
    hapticsEnabled,
    themeMode,
    selectedCEFRLevels,
    toggleNotifications,
    toggleSound,
    toggleHaptics,
    toggleCEFRLevel,
    reminderTime,
    setReminderTime,
    newCardsPerDay,
    setNewCardsPerDay,
  } = useSettingsStore();

  const [progress, setProgress] = useState<UserProgress | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      loadProgress();
    }, [])
  );

  const loadProgress = async () => {
    try {
      setIsLoading(true);
      const { getUserProgress } = await import('../../lib/services/progressService');
      const data = await getUserProgress();
      
      if (data) {
        setProgress(data);
        // Read the profile at call time instead of from the closure: this
        // function is captured by a useFocusEffect callback with empty deps,
        // so a closure variable holds the FIRST render's value — usually null
        // while auth was still loading, meaning the store never received the
        // fresh server values.
        const current = useUserStore.getState().profile;
        if (current) {
          setProfile({
            ...current,
            totalXp: data.totalXp,
            currentStreak: data.currentStreak,
            longestStreak: data.longestStreak,
          });
        }
      }
    } catch (error) {
      console.error('Error loading progress:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Only place that may prompt for permission. Scheduling itself is driven by
  // the effect in _layout that watches these settings — doing it here too meant
  // two concurrent cancel-then-schedule runs, which could leave duplicates.
  const handleToggleNotifications = async () => {
    if (!notificationsEnabled) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        Alert.alert(
          'Notificaciones bloqueadas',
          'Para recibir recordatorios, activa las notificaciones de VinsLingo en los ajustes de tu dispositivo.'
        );
        return; // leave the setting off
      }
    }
    toggleNotifications();
  };

  const levelInfo = getCurrentLevel();

  const handleSignOut = () => {
    Alert.alert(
      'Cerrar Sesión',
      '¿Estás seguro de que quieres cerrar sesión?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { 
          text: 'Cerrar Sesión', 
          style: 'destructive',
          onPress: signOut,
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[
        styles.content,
        // Centre and cap the column instead of stretching it across an
        // unfolded/tablet screen; tighten the top gap on short screens.
        { maxWidth: contentMaxWidth, width: '100%', alignSelf: 'center', paddingTop: headerTop, paddingLeft: padLeft, paddingRight: padRight },
      ]}>
      <View style={styles.header}>
        <Text style={styles.title}>Perfil</Text>
      </View>

      {/* User Info */}
      <Card style={styles.userCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>👤</Text>
        </View>
        <Text style={styles.userName}>
          {profile?.displayName || user?.email?.split('@')[0] || 'Usuario'}
        </Text>
        {user?.email && (
          <Text style={styles.userEmail}>{user.email}</Text>
        )}
        <View style={styles.levelContainer}>
          <Text style={styles.levelBadge}>Nivel {levelInfo.level}</Text>
          <Text style={styles.levelTitle}>{levelInfo.title}</Text>
        </View>
        <View style={styles.xpContainer}>
          <Text style={styles.xpText}>{progress?.totalXp ?? profile?.totalXp ?? 0} XP total</Text>
          <ProgressBar 
            current={levelInfo.progress} 
            total={100} 
            showLabel={false}
            color="#F59E0B"
          />
        </View>
      </Card>

      {/* Stats */}
      <Card style={styles.statsCard}>
        <Text style={styles.sectionTitle}>Estadísticas</Text>
        {isLoading ? (
          <ActivityIndicator size="small" color="#4F46E5" style={{ marginVertical: 20 }} />
        ) : (
          <>
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{progress?.currentStreak ?? 0}</Text>
                <Text style={styles.statLabel}>🔥 Racha</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{progress?.longestStreak ?? 0}</Text>
                <Text style={styles.statLabel}>🏆 Mejor</Text>
              </View>
            </View>
            <View style={[styles.statsRow, { marginTop: 16 }]}>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{progress?.wordsStudied ?? 0}</Text>
                <Text style={styles.statLabel}>📚 Palabras</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{progress?.wordsMastered ?? 0}</Text>
                <Text style={styles.statLabel}>⭐ Dominadas</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{progress?.accuracy ?? 0}%</Text>
                <Text style={styles.statLabel}>🎯 Precisión</Text>
              </View>
            </View>
          </>
        )}
      </Card>

      {/* Settings */}
      <Card style={styles.settingsCard}>
        <Text style={styles.sectionTitle}>Configuración</Text>
        
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Meta diaria</Text>
          <Text style={styles.settingValue}>{dailyGoalMinutes} min</Text>
        </View>

        <Pressable
          style={styles.settingRow}
          onPress={handleToggleNotifications}
          accessibilityRole="switch"
          accessibilityLabel="Notificaciones"
          accessibilityState={{ checked: notificationsEnabled }}
        >
          <Text style={styles.settingLabel}>Notificaciones</Text>
          <Text style={styles.settingToggle}>
            {notificationsEnabled ? '✅' : '❌'}
          </Text>
        </Pressable>

        <Pressable style={styles.settingRow} onPress={toggleSound}>
          <Text style={styles.settingLabel}>Sonido</Text>
          <Text style={styles.settingToggle}>
            {soundEnabled ? '🔊' : '🔇'}
          </Text>
        </Pressable>

        <Pressable style={styles.settingRow} onPress={toggleHaptics}>
          <Text style={styles.settingLabel}>Vibración</Text>
          <Text style={styles.settingToggle}>
            {hapticsEnabled ? '📳' : '📴'}
          </Text>
        </Pressable>

        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Tema</Text>
          <Text style={styles.settingValue}>
            {themeMode === 'light' ? '☀️ Claro' : 
             themeMode === 'dark' ? '🌙 Oscuro' : '⚙️ Sistema'}
          </Text>
        </View>

        {notificationsEnabled && (
          <View style={[styles.settingRow, { flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Text style={[styles.settingLabel, { marginBottom: 10 }]}>⏰ Hora del recordatorio</Text>
            <View style={styles.chipRow}>
              {REMINDER_TIMES.map((t) => (
                <Pressable
                  key={t}
                  style={[styles.chip, reminderTime === t && styles.chipSelected]}
                  onPress={() => setReminderTime(t)}
                  accessibilityRole="button"
                  accessibilityLabel={`Recordatorio a las ${t}`}
                >
                  <Text style={[styles.chipText, reminderTime === t && styles.chipTextSelected]}>{t}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <View style={[styles.settingRow, { flexDirection: 'column', alignItems: 'flex-start' }]}>
          <Text style={[styles.settingLabel, { marginBottom: 4 }]}>🆕 Palabras nuevas al día</Text>
          <Text style={styles.settingHint}>
            Limita cuánto material nuevo entra cada día en la Sesión Inteligente. Los repasos nunca se limitan.
          </Text>
          <View style={styles.chipRow}>
            {NEW_CARD_LIMITS.map((n) => (
              <Pressable
                key={n}
                style={[styles.chip, newCardsPerDay === n && styles.chipSelected]}
                onPress={() => setNewCardsPerDay(n)}
                accessibilityRole="button"
                accessibilityLabel={n === 0 ? 'Sin límite de palabras nuevas' : `${n} palabras nuevas al día`}
              >
                <Text style={[styles.chipText, newCardsPerDay === n && styles.chipTextSelected]}>
                  {n === 0 ? '∞' : n}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[styles.settingRow, styles.lastRow, { flexDirection: 'column', alignItems: 'flex-start' }]}>
          <Text style={[styles.settingLabel, { marginBottom: 12 }]}>📊 Niveles de vocabulario</Text>
          <View style={styles.cefrContainer}>
            {(['A1', 'A2', 'B1', 'B2', 'C1'] as const).map((level) => (
              <Pressable
                key={level}
                style={[
                  styles.cefrButton,
                  selectedCEFRLevels.includes(level) && styles.cefrButtonSelected,
                ]}
                onPress={() => toggleCEFRLevel(level)}
              >
                <Text style={[
                  styles.cefrButtonText,
                  selectedCEFRLevels.includes(level) && styles.cefrButtonTextSelected,
                ]}>
                  {level}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.cefrHint}>
            Solo verás palabras de los niveles seleccionados
          </Text>
        </View>
      </Card>

      {/* Sign Out */}
      <Pressable style={styles.signOutButton} onPress={handleSignOut}>
        <Text style={styles.signOutText}>🚪 Cerrar Sesión</Text>
      </Pressable>

      {/* App Info */}
      <View style={styles.appInfo}>
        <Text style={styles.appVersion}>VinsLingo v1.0.0</Text>
        <Text style={styles.appTagline}>Aprende inglés con repetición espaciada</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  content: {
    paddingBottom: 40,
  },
  header: {
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1F2937',
  },
  userCard: {
    alignItems: 'center',
    marginBottom: 16,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: {
    fontSize: 40,
  },
  userName: {
    fontSize: 22,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 4,
  },
  userEmail: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 12,
  },
  levelContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  levelBadge: {
    backgroundColor: '#F59E0B',
    color: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    fontSize: 12,
    fontWeight: '600',
    overflow: 'hidden',
  },
  levelTitle: {
    fontSize: 16,
    color: '#6B7280',
  },
  xpContainer: {
    width: '100%',
  },
  xpText: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 8,
  },
  statsCard: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 16,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  stat: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 32,
    fontWeight: '700',
    color: '#1F2937',
  },
  statLabel: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 4,
  },
  settingsCard: {
    marginBottom: 24,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  settingLabel: {
    fontSize: 16,
    color: '#1F2937',
  },
  settingValue: {
    fontSize: 16,
    color: '#6B7280',
  },
  settingToggle: {
    fontSize: 20,
  },
  signOutButton: {
    backgroundColor: '#FEE2E2',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 24,
  },
  signOutText: {
    color: '#DC2626',
    fontSize: 16,
    fontWeight: '600',
  },
  appInfo: {
    alignItems: 'center',
  },
  appVersion: {
    fontSize: 14,
    color: '#9CA3AF',
  },
  appTagline: {
    fontSize: 12,
    color: '#D1D5DB',
    marginTop: 4,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  chipSelected: {
    borderColor: '#4F46E5',
    backgroundColor: '#EEF2FF',
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6B7280',
  },
  chipTextSelected: {
    color: '#4F46E5',
  },
  settingHint: {
    fontSize: 12,
    color: '#9CA3AF',
    marginBottom: 10,
    lineHeight: 16,
  },
  cefrContainer: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  cefrButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  cefrButtonSelected: {
    borderColor: '#4F46E5',
    backgroundColor: '#EEF2FF',
  },
  cefrButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6B7280',
  },
  cefrButtonTextSelected: {
    color: '#4F46E5',
  },
  cefrHint: {
    fontSize: 12,
    color: '#9CA3AF',
    fontStyle: 'italic',
  },
});

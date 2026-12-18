import { useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { useUserStore } from '../../stores/useUserStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { todayString } from '../../lib/utils/streak';
import { Card } from '../../components/ui/Card';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { Button } from '../../components/ui/Button';

export default function HomeScreen() {
  const { contentMaxWidth, padLeft, padRight, headerTop } = useResponsiveLayout();
  const router = useRouter();
  const { todayXp, todayMinutes, todayCardsStudied, profile, resetIfNewDay, streakFreezes, lastFreezeUsedAt } = useUserStore();
  const { dailyGoalMinutes, cardsPerSession } = useSettingsStore();
  const { getCurrentLevel } = useUserStore();
  const levelInfo = getCurrentLevel();

  useFocusEffect(
    useCallback(() => {
      resetIfNewDay();
    }, [resetIfNewDay])
  );

  const streak = profile?.currentStreak ?? 0;
  const goalProgress = Math.min(100, Math.round((todayMinutes / dailyGoalMinutes) * 100));

  return (
    <ScrollView style={styles.container} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[
        styles.content,
        // Centre and cap the column instead of stretching it across an
        // unfolded/tablet screen; tighten the top gap on short screens.
        { maxWidth: contentMaxWidth, width: '100%', alignSelf: 'center', paddingTop: headerTop, paddingLeft: padLeft, paddingRight: padRight },
      ]}>
      <View style={styles.header}>
        <Text style={styles.greeting}>¡Hola! 👋</Text>
        <Text style={styles.subtitle}>Continúa tu aprendizaje</Text>
      </View>

      {/* Streak Card */}
      <Card style={styles.streakCard}>
        <View style={styles.streakContent}>
          <Text style={styles.streakEmoji}>🔥</Text>
          <View style={styles.streakInfo}>
            <Text style={styles.streakNumber}>{streak}</Text>
            <Text style={styles.streakLabel}>días de racha</Text>
          </View>
          <View
            style={styles.freezeBadge}
            accessibilityLabel={`${streakFreezes} protecciones de racha disponibles`}
          >
            <Text style={styles.freezeEmoji}>🛡️</Text>
            <Text style={styles.freezeCount}>{streakFreezes}</Text>
          </View>
        </View>
        {lastFreezeUsedAt === todayString() ? (
          <Text style={styles.freezeNote}>
            🛡️ Usaste una protección: tu racha sigue intacta.
          </Text>
        ) : (
          <Text style={styles.freezeNote}>
            Las protecciones salvan tu racha si fallas un día. Se recargan cada semana.
          </Text>
        )}
      </Card>

      {/* Daily Progress */}
      <Card style={styles.progressCard}>
        <Text style={styles.cardTitle}>Progreso de hoy</Text>
        <View style={styles.progressRow}>
          <Text style={styles.progressLabel}>Meta diaria</Text>
          <Text style={styles.progressValue}>{goalProgress}%</Text>
        </View>
        <ProgressBar 
          current={todayMinutes} 
          total={dailyGoalMinutes} 
          showLabel={false}
        />
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{todayXp}</Text>
            <Text style={styles.statLabel}>XP</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{todayMinutes}</Text>
            <Text style={styles.statLabel}>minutos</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{todayCardsStudied}</Text>
            <Text style={styles.statLabel}>tarjetas</Text>
          </View>
        </View>
      </Card>

      {/* Level Card */}
      <Card style={styles.levelCard}>
        <View style={styles.levelHeader}>
          <Text style={styles.levelBadge}>Nivel {levelInfo.level}</Text>
          <Text style={styles.levelTitle}>{levelInfo.title}</Text>
        </View>
        <ProgressBar 
          current={levelInfo.progress} 
          total={100} 
          showLabel={false}
          color="#F59E0B"
        />
      </Card>

      {/* Action Buttons */}
      <View style={styles.actions}>
        <Button
          onPress={() => router.push({ pathname: '/study/smart', params: { limit: String(cardsPerSession) } })}
          fullWidth
          size="lg"
        >
          ⚡  Sesión Inteligente
        </Button>
        <Button onPress={() => router.push('/learn')} variant="secondary" fullWidth size="lg">
          📚  Empezar Lección
        </Button>
        <Button 
          onPress={() => router.push('/review')} 
          variant="secondary" 
          fullWidth 
          size="lg"
        >
          🔄  Repasar Vocabulario
        </Button>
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
    paddingBottom: 20,
  },
  header: {
    marginBottom: 24,
  },
  greeting: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1F2937',
  },
  subtitle: {
    fontSize: 16,
    color: '#6B7280',
    marginTop: 4,
  },
  streakCard: {
    backgroundColor: '#FEF3C7',
    marginBottom: 16,
  },
  streakContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  streakEmoji: {
    fontSize: 48,
  },
  streakInfo: {
    flex: 1,
  },
  freezeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  freezeEmoji: {
    fontSize: 16,
  },
  freezeCount: {
    fontSize: 16,
    fontWeight: '700',
    color: '#92400E',
  },
  freezeNote: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 10,
    lineHeight: 16,
  },
  streakNumber: {
    fontSize: 32,
    fontWeight: '700',
    color: '#92400E',
  },
  streakLabel: {
    fontSize: 14,
    color: '#B45309',
  },
  progressCard: {
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
    marginBottom: 16,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  progressLabel: {
    fontSize: 14,
    color: '#6B7280',
  },
  progressValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4F46E5',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  stat: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1F2937',
  },
  statLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 4,
  },
  levelCard: {
    marginBottom: 24,
  },
  levelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  levelBadge: {
    backgroundColor: '#F59E0B',
    color: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    fontSize: 14,
    fontWeight: '600',
    overflow: 'hidden',
  },
  levelTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
  },
  actions: {
    gap: 12,
  },
});

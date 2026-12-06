import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MAX_STREAK_FREEZES,
  todayString as getTodayDateString,
  refillFreezes,
  resolveStreakOnOpen,
  streakAfterStudy,
} from '../lib/utils/streak';
import { rolledOver } from '../lib/utils/dailyStats';

interface UserProfile {
  id: string;
  username?: string;
  displayName?: string;
  nativeLanguage: string;
  targetLanguage: string;
  dailyGoalMinutes: number;
  currentStreak: number;
  longestStreak: number;
  totalXp: number;
  cefrLevel: string;
  createdAt: string;
}

interface UserState {
  // Estado del usuario
  profile: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  
  // Estadísticas diarias
  todayXp: number;
  todayMinutes: number;
  todayCardsStudied: number;
  /**
   * The day the today* counters belong to. Deliberately separate from
   * lastStudyDate: several actions stamp lastStudyDate, so using it for the
   * daily rollover meant whichever action ran second saw "same day" and
   * accumulated onto the PREVIOUS day's totals.
   */
  statsDate: string | null;
  lastStudyDate: string | null;

  // Streak freezes: absorb a single missed day so one busy day doesn't wipe a
  // long streak. Refilled once per ISO week.
  streakFreezes: number;
  freezesWeek: string | null;
  lastFreezeUsedAt: string | null;
  
  // Acciones
  setProfile: (profile: UserProfile) => void;
  updateProfile: (updates: Partial<UserProfile>) => void;
  clearProfile: () => void;
  
  // XP y progreso
  addXp: (amount: number) => void;
  addStudyTime: (minutes: number) => void;
  addCardsStudied: (count: number) => void;
  checkAndUpdateStreak: () => void;
  resetIfNewDay: () => void;
  
  // Getters
  getCurrentLevel: () => { level: number; title: string; progress: number };
}

const LEVEL_THRESHOLDS = [
  { level: 1, xp: 0, title: 'Principiante' },
  { level: 2, xp: 500, title: 'Aprendiz' },
  { level: 3, xp: 1500, title: 'Estudiante' },
  { level: 4, xp: 3500, title: 'Intermedio' },
  { level: 5, xp: 7000, title: 'Avanzado' },
  { level: 6, xp: 12000, title: 'Experto' },
  { level: 7, xp: 20000, title: 'Maestro' },
];

export const useUserStore = create<UserState>()(
  persist(
    (set, get) => ({
      profile: null,
      isAuthenticated: false,
      isLoading: true,
      
      todayXp: 0,
      todayMinutes: 0,
      todayCardsStudied: 0,
      statsDate: null,
      lastStudyDate: null,
      streakFreezes: MAX_STREAK_FREEZES,
      freezesWeek: null,
      lastFreezeUsedAt: null,

      setProfile: (profile) => {
        set({ profile, isAuthenticated: true, isLoading: false });
      },

      updateProfile: (updates) => {
        const current = get().profile;
        if (current) {
          set({ profile: { ...current, ...updates } });
        }
      },

      clearProfile: () => {
        set({ 
          profile: null, 
          isAuthenticated: false, 
          isLoading: false,
          todayXp: 0,
          todayMinutes: 0,
          todayCardsStudied: 0,
          statsDate: null,
        });
      },

      addXp: (amount) => {
        const today = getTodayDateString();
        const state = get();
        const base = rolledOver(state, today);

        set({
          ...base,
          todayXp: base.todayXp + amount,
          lastStudyDate: today,
          ...(state.profile
            ? { profile: { ...state.profile, totalXp: state.profile.totalXp + amount } }
            : {}),
        });
      },

      addStudyTime: (minutes) => {
        const today = getTodayDateString();
        const state = get();
        const base = rolledOver(state, today);

        set({
          ...base,
          todayMinutes: base.todayMinutes + minutes,
          lastStudyDate: today,
        });
      },

      addCardsStudied: (count) => {
        const today = getTodayDateString();
        const state = get();
        const base = rolledOver(state, today);

        set({
          ...base,
          todayCardsStudied: base.todayCardsStudied + count,
          lastStudyDate: today,
        });
      },

      resetIfNewDay: () => {
        const state = get();
        const today = getTodayDateString();

        // Refill freezes BEFORE the early return: someone who studies every day
        // never reaches the code below, so their spent freezes never came back.
        const { freezes, week } = refillFreezes(state.freezesWeek, state.streakFreezes);
        if (freezes !== state.streakFreezes || week !== state.freezesWeek) {
          set({ streakFreezes: freezes, freezesWeek: week });
        }

        if (state.lastStudyDate === today) return;

        const resolution = resolveStreakOnOpen(
          {
            currentStreak: state.profile?.currentStreak ?? 0,
            lastStudyDate: state.lastStudyDate,
            freezes,
          },
          today
        );

        const updates: Partial<UserState> = {
          todayXp: 0,
          todayMinutes: 0,
          todayCardsStudied: 0,
          statsDate: today,
          streakFreezes: resolution.freezes,
          freezesWeek: week,
        };

        if (resolution.usedFreeze) {
          updates.lastFreezeUsedAt = today;
          // Persist the shifted date so the chain continues when they study.
          updates.lastStudyDate = resolution.lastStudyDate;
        }

        if (state.profile && state.profile.currentStreak !== resolution.currentStreak) {
          updates.profile = { ...state.profile, currentStreak: resolution.currentStreak };
        }

        set(updates as Partial<UserState>);
      },

      checkAndUpdateStreak: () => {
        const state = get();
        if (!state.profile) return;

        const newStreak = streakAfterStudy(
          state.profile.currentStreak,
          state.lastStudyDate,
          getTodayDateString()
        );

        set({
          profile: {
            ...state.profile,
            currentStreak: newStreak,
            longestStreak: Math.max(newStreak, state.profile.longestStreak),
          },
        });
      },

      getCurrentLevel: () => {
        const xp = get().profile?.totalXp ?? 0;
        
        let currentLevel = LEVEL_THRESHOLDS[0];
        let nextLevel = LEVEL_THRESHOLDS[1];
        
        for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
          if (xp >= LEVEL_THRESHOLDS[i].xp) {
            currentLevel = LEVEL_THRESHOLDS[i];
            nextLevel = LEVEL_THRESHOLDS[i + 1] || currentLevel;
            break;
          }
        }
        
        const xpInLevel = xp - currentLevel.xp;
        const xpForNextLevel = nextLevel.xp - currentLevel.xp;
        const progress = xpForNextLevel > 0 ? (xpInLevel / xpForNextLevel) * 100 : 100;
        
        return {
          level: currentLevel.level,
          title: currentLevel.title,
          progress: Math.min(100, Math.round(progress)),
        };
      },
    }),
    {
      name: 'vinslingo-user',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  latestDateString,
  localDateString,
  localYesterdayString,
  visibleStreak,
} from '../lib/services/progressLogic';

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
  lastStudyDate: string | null;
  // Último día estudiado según el servidor (cualquier dispositivo). Aparte de
  // lastStudyDate, que también decide cuándo se reinician las cifras de hoy.
  remoteLastStudyDate: string | null;
  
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
  setRemoteLastStudyDate: (date: string | null) => void;
  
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

// Día local, no UTC: ver localDateString en lib/services/progressLogic.ts.
function getTodayDateString(): string {
  return localDateString();
}

// Cifras de hoy sobre las que sumar. En un día nuevo empiezan TODAS de cero a la
// vez: si cada acción reiniciara solo la suya, la primera marcaría el día como
// empezado y las otras sumarían sobre lo de ayer.
function todayTotals(
  state: Pick<UserState, 'todayXp' | 'todayMinutes' | 'todayCardsStudied' | 'lastStudyDate'>
) {
  const today = getTodayDateString();
  const { todayXp, todayMinutes, todayCardsStudied, lastStudyDate } = state;
  return lastStudyDate === today
    ? { todayXp, todayMinutes, todayCardsStudied, lastStudyDate }
    : { todayXp: 0, todayMinutes: 0, todayCardsStudied: 0, lastStudyDate: today };
}

export const useUserStore = create<UserState>()(
  persist(
    (set, get) => ({
      profile: null,
      isAuthenticated: false,
      isLoading: true,
      
      todayXp: 0,
      todayMinutes: 0,
      todayCardsStudied: 0,
      lastStudyDate: null,
      remoteLastStudyDate: null,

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
          remoteLastStudyDate: null,
        });
      },

      setRemoteLastStudyDate: (date) => set({ remoteLastStudyDate: date }),

      addXp: (amount) =>
        set((state) => {
          const today = todayTotals(state);
          return {
            ...today,
            todayXp: today.todayXp + amount,
            profile: state.profile
              ? { ...state.profile, totalXp: state.profile.totalXp + amount }
              : null,
          };
        }),

      addStudyTime: (minutes) =>
        set((state) => {
          const today = todayTotals(state);
          return { ...today, todayMinutes: today.todayMinutes + minutes };
        }),

      addCardsStudied: (count) =>
        set((state) => {
          const today = todayTotals(state);
          return { ...today, todayCardsStudied: today.todayCardsStudied + count };
        }),

      resetIfNewDay: () => {
        const state = get();
        const today = getTodayDateString();
        
        if (state.lastStudyDate === today) return;
        
        const updates: Partial<UserState> = {
          todayXp: 0,
          todayMinutes: 0,
          todayCardsStudied: 0,
        };
        
        if (state.profile) {
          const lastStudy = latestDateString(state.lastStudyDate, state.remoteLastStudyDate);
          updates.profile = {
            ...state.profile,
            currentStreak: visibleStreak(state.profile.currentStreak, lastStudy),
          };
        }
        
        set(updates as any);
      },

      checkAndUpdateStreak: () => {
        const state = get();
        if (!state.profile) return;
        
        const today = getTodayDateString();
        const yesterdayStr = localYesterdayString();
        const lastStudy = latestDateString(state.lastStudyDate, state.remoteLastStudyDate);
        
        let newStreak = state.profile.currentStreak;
        
        if (lastStudy === today) {
          // Ya estudió hoy, no cambiar streak
        } else if (lastStudy === yesterdayStr) {
          // Estudió ayer, incrementar streak
          newStreak = state.profile.currentStreak + 1;
        } else {
          // No estudió ayer, resetear streak a 1 (está estudiando ahora)
          newStreak = 1;
        }
        
        const longestStreak = Math.max(newStreak, state.profile.longestStreak);
        
        set({
          profile: {
            ...state.profile,
            currentStreak: newStreak,
            longestStreak,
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

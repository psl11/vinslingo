import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, SafeAreaView, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlashCard } from '../../components/cards/FlashCard';
import { AnswerButtons } from '../../components/cards/AnswerButtons';
import { TypingCard } from '../../components/cards/TypingCard';
import { ListeningCard } from '../../components/cards/ListeningCard';
import { ClozeCard } from '../../components/cards/ClozeCard';
import { canCloze } from '../../lib/utils/cloze';
import type { MatchResult } from '../../lib/utils/fuzzyMatch';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useStudyStore } from '../../stores/useStudyStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { useUserStore } from '../../stores/useUserStore';
import { SimpleQuality, getEstimatedIntervals } from '../../lib/srs/sm2';

export default function StudyScreen() {
  const { id, categories, mode, limit } = useLocalSearchParams<{ id: string; categories?: string; mode?: string; limit?: string }>();
  // Memoize so the array reference is stable across renders; otherwise the
  // load effect (which depends on it) would re-run on every render and
  // restart the study session in a loop.
  const selectedReviewCategories = useMemo(
    () => (categories ? categories.split(',') : undefined),
    [categories]
  );
  const isTypingMode = mode === 'typing';
  const isListeningMode = mode === 'listening';
  const isClozeMode = mode === 'cloze';
  // 'review' (SRS-due), 'difficult' (leeches) and 'smart' (mixed) are all
  // review-style sessions (they update SRS and count as review for XP/streak).
  const isReviewLike = id === 'review' || id === 'difficult' || id === 'smart';
  const cardLimit = limit ? parseInt(limit, 10) : 20;
  const router = useRouter();
  const { contentMaxWidth, isShort } = useResponsiveLayout();
  const [isFlipped, setIsFlipped] = useState(false);
  const [responseStart, setResponseStart] = useState(Date.now());
  const [isLoading, setIsLoading] = useState(true);
  const [noCards, setNoCards] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [cardKey, setCardKey] = useState(0);
  // Re-entrancy guards: these handlers are async, so a fast double-tap could
  // otherwise answer the same card twice (skipping a card) or award XP and
  // streak twice. Refs are used because they update immediately, unlike state.
  const isAnsweringRef = useRef(false);
  const isFinishingRef = useRef(false);

  const {
    currentSession,
    startSession,
    answerCard,
    nextCard,
    endSession,
    getCurrentCard,
    getSessionStats,
    isCurrentCardRetry,
  } = useStudyStore();
  
  const { selectedCEFRLevels, newCardsPerDay } = useSettingsStore();
  const { addXp, addStudyTime, addCardsStudied, checkAndUpdateStreak } = useUserStore();

  const currentCard = getCurrentCard();
  const stats = getSessionStats();
  const currentIndex = currentSession?.currentIndex ?? 0;
  const isRetry = isCurrentCardRetry();

  // Reset per-card UI state when the card changes. Resetting responseStart
  // here is what makes the recorded response time correct in typing/listening/
  // cloze modes, which never flip (previously it stayed at screen-mount time,
  // so response times grew across the whole session).
  useEffect(() => {
    setIsFlipped(false);
    setCardKey(prev => prev + 1);
    setResponseStart(Date.now());
  }, [currentIndex]);

  useEffect(() => {
    async function loadCards() {
      try {
        setIsLoading(true);
        setNoCards(false);
        
        const { getVocabularyForLesson, getDueVocabulary, getDifficultVocabulary, getSmartSession } = await import('../../lib/services/vocabularyService');

        let cards;
        if (id === 'review') {
          cards = await getDueVocabulary(cardLimit, selectedCEFRLevels, selectedReviewCategories);
        } else if (id === 'difficult') {
          cards = await getDifficultVocabulary(cardLimit, selectedCEFRLevels);
        } else if (id === 'smart') {
          cards = await getSmartSession(cardLimit, selectedCEFRLevels, newCardsPerDay);
        } else {
          cards = await getVocabularyForLesson(id || 'ngsl', cardLimit, selectedCEFRLevels);
        }

        if (cards.length > 0) {
          startSession(isReviewLike ? 'review' : 'lesson', cards);
        } else {
          setNoCards(true);
        }
      } catch (error) {
        console.error('Error loading cards:', error);
        setNoCards(true);
      } finally {
        setIsLoading(false);
      }
    }
    
    loadCards();
    
    return () => {
      endSession();
    };
  }, [id, selectedCEFRLevels, selectedReviewCategories, newCardsPerDay]);

  const handleFlip = (flipped: boolean) => {
    setIsFlipped(flipped);
    if (flipped) {
      setResponseStart(Date.now());
    }
  };

  // Handler for typing mode results — hints degrade SM2 quality
  const handleTypingResult = async (result: MatchResult, _userInput: string, hintsUsed: number) => {
    if (result === 'wrong') {
      await handleAnswer('again');
      return;
    }
    // Base quality for correct/close answers, then degrade by hints
    // exact + 0 hints = easy, exact + 1 hint = good, exact + 2+ hints = hard
    // close + 0 hints = good, close + 1+ hints = hard
    const baseMap: Record<string, SimpleQuality> = {
      'exact': 'easy',
      'close': 'good',
    };
    let quality = baseMap[result] ?? 'good';
    if (hintsUsed >= 2) {
      quality = 'hard';
    } else if (hintsUsed === 1) {
      quality = quality === 'easy' ? 'good' : 'hard';
    }
    await handleAnswer(quality);
  };

  const handleAnswer = async (quality: SimpleQuality) => {
    if (isAnsweringRef.current) return;
    isAnsweringRef.current = true;
    try {
      const responseTimeMs = Date.now() - responseStart;

      // Penalize retried cards: cap at 'good' and downgrade 'good' to 'hard' for SM2
      const effectiveQuality: SimpleQuality = isRetry && quality === 'good' ? 'hard' : quality;

      // Save progress for this card to database
      await saveCardProgress(effectiveQuality);

      // Update session state
      answerCard(effectiveQuality, responseTimeMs);
      setIsFlipped(false);

      // Check if session is complete
      const hasMore = nextCard();
      if (!hasMore) {
        setShowSummary(true);
      }
    } finally {
      isAnsweringRef.current = false;
    }
  };

  const saveCardProgress = async (quality: SimpleQuality) => {
    if (!currentCard) return;

    const cardId = currentCard.id;

    try {
      const { updateUserVocabularyAfterReview } = await import('../../lib/database/queries');
      const { syncVocabularyProgress } = await import('../../lib/services/progressService');
      const { calculateSM2 } = await import('../../lib/srs/sm2');
      
      // Convert SimpleQuality to number for SM2
      const qualityMap: Record<SimpleQuality, number> = {
        'again': 1,
        'hard': 3,
        'good': 4,
        'easy': 5,
      };
      const qualityNum = qualityMap[quality];
      
      const sm2Result = calculateSM2({
        easeFactor: currentCard.easeFactor ?? 2.5,
        interval: currentCard.interval ?? 0,
        repetitions: currentCard.repetitions ?? 0,
      }, qualityNum as 0 | 1 | 2 | 3 | 4 | 5);
      
      const progressData = {
        easeFactor: sm2Result.easeFactor,
        interval: sm2Result.interval,
        repetitions: sm2Result.repetitions,
        nextReviewAt: sm2Result.nextReviewAt.getTime(),
        isCorrect: qualityNum >= 3,
      };
      
      // Save to local SQLite (offline-first source of truth) — this must finish
      // before we advance, it's a fast local write.
      await updateUserVocabularyAfterReview(cardId, progressData);

      // Push to Supabase WITHOUT blocking the UI: this is 2-3 network
      // round-trips and the card must not wait for it. syncVocabularyProgress
      // already queues the change locally if it fails, so fire-and-forget is
      // safe and nothing is lost offline.
      void syncVocabularyProgress(cardId, progressData).catch((error) => {
        console.error('Background Supabase sync failed (queued for retry):', error);
      });
    } catch (error) {
      console.error('Error saving progress:', error);
    }
  };

  const handleClose = () => {
    Alert.alert(
      'Abandonar Lección',
      '¿Estás seguro de que quieres salir? Tu progreso hasta ahora se guardará.',
      [
        { text: 'Continuar', style: 'cancel' },
        {
          text: 'Abandonar',
          style: 'destructive',
          // Each card's progress is already persisted as it's answered, so
          // there's nothing extra to flush here.
          onPress: () => {
            endSession();
            router.back();
          },
        },
      ]
    );
  };

  const handleFinish = async () => {
    // Guard against a double-tap awarding XP/streak twice.
    if (isFinishingRef.current) return;
    isFinishingRef.current = true;

    const sessionDuration = Math.round((Date.now() - (currentSession?.startedAt || Date.now())) / 1000);
    const xpEarned = stats.correct * 10;
    const studyMinutes = Math.max(1, Math.round(sessionDuration / 60));
    const sessionType = currentSession?.type || 'lesson';
    const cardsCompleted = stats.completed;
    const cardsCorrect = stats.correct;

    // Update streak BEFORE addXp (which sets lastStudyDate = today)
    checkAndUpdateStreak();
    addXp(xpEarned);
    addStudyTime(studyMinutes);
    addCardsStudied(cardsCompleted);

    // Persist the session to Supabase in the background. saveStudySession does
    // several network round-trips (insert + XP + streak) and queues locally on
    // failure, so don't make the user wait on the summary screen for it.
    import('../../lib/services/progressService')
      .then(({ saveStudySession }) =>
        saveStudySession(sessionType, cardsCompleted, cardsCorrect, sessionDuration, xpEarned)
      )
      .catch((error) => console.error('Background session save failed (queued):', error));

    setShowSummary(false);
    endSession();
    router.back();
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loading}>
          <Text style={styles.loadingText}>Cargando tarjetas...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (noCards) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loading}>
          <Text style={styles.emptyEmoji}>🎉</Text>
          <Text style={styles.emptyTitle}>
            {id === 'difficult'
              ? '¡Sin palabras difíciles!'
              : id === 'review' || id === 'smart' ? '¡Todo al día!' : '¡Felicidades!'}
          </Text>
          <Text style={styles.emptyText}>
            {id === 'difficult'
              ? 'No tienes palabras que se te resistan ahora mismo. ¡Buen trabajo!'
              : id === 'smart'
              ? 'No hay repasos pendientes ni palabras nuevas disponibles ahora mismo.'
              : id === 'review'
              ? 'No tienes tarjetas para repasar ahora. Estudia nuevas palabras para generar repasos.'
              : 'Has completado todas las tarjetas de esta categoría.'}
          </Text>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>Volver</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // Show summary modal when session is complete
  if (showSummary && currentSession) {
    const uniqueCardIds = new Set(currentSession.results.map(r => r.cardId));
    const uniqueCards = uniqueCardIds.size;
    const totalAnswers = currentSession.results.length;
    const retriedCards = totalAnswers - uniqueCards;
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalEmoji}>🎉</Text>
            <Text style={styles.modalTitle}>¡Sesión Completada!</Text>
            
            <View style={styles.summaryStats}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Tarjetas estudiadas:</Text>
                <Text style={styles.summaryValue}>{uniqueCards}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>✅ Correctas:</Text>
                <Text style={[styles.summaryValue, styles.correctValue]}>{stats.correct}</Text>
              </View>
              {stats.incorrect > 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>❌ Aún difíciles:</Text>
                  <Text style={[styles.summaryValue, styles.incorrectValue]}>{stats.incorrect}</Text>
                </View>
              )}
              {retriedCards > 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>🔁 Repetidas:</Text>
                  <Text style={styles.summaryValue}>{retriedCards}</Text>
                </View>
              )}
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>⭐ XP ganado:</Text>
                <Text style={[styles.summaryValue, styles.xpValue]}>{stats.correct * 10}</Text>
              </View>
            </View>

            <Pressable style={styles.finishButton} onPress={handleFinish}>
              <Text style={styles.finishButtonText}>Continuar</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!currentSession || !currentCard) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loading}>
          <Text style={styles.loadingText}>Preparando sesión...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const totalCards = currentSession.cards.length;
  const intervals = getEstimatedIntervals({
    easeFactor: currentCard.easeFactor ?? 2.5,
    interval: currentCard.interval ?? 0,
    repetitions: currentCard.repetitions ?? 0,
  });

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { maxWidth: contentMaxWidth, width: '100%', alignSelf: 'center' }]}>
        <Pressable
          onPress={handleClose}
          style={styles.closeButton}
          accessibilityRole="button"
          accessibilityLabel="Salir de la sesión de estudio"
        >
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
        <View style={styles.progressContainer}>
          <ProgressBar
            current={currentIndex + 1}
            total={totalCards}
            showLabel={true}
          />
        </View>
      </View>

      {/* Card Area */}
      <View
        style={[
          styles.cardContainer,
          // Centre and cap: a flashcard stretched across an unfolded display is
          // unreadable. On a short screen give the card the padding back.
          { maxWidth: contentMaxWidth, width: '100%', alignSelf: 'center' },
          isShort && styles.cardContainerShort,
        ]}
      >
        {isListeningMode ? (
          <ListeningCard
            key={cardKey}
            word={currentCard.word}
            translation={currentCard.translation}
            example={currentCard.example_sentence}
            exampleTranslation={currentCard.example_translation}
            cefrLevel={currentCard.cefr_level}
            onResult={handleTypingResult}
          />
        ) : isClozeMode && canCloze(currentCard.word, currentCard.example_sentence) ? (
          <ClozeCard
            key={cardKey}
            word={currentCard.word}
            translation={currentCard.translation}
            sentence={currentCard.example_sentence!}
            sentenceTranslation={currentCard.example_translation}
            cefrLevel={currentCard.cefr_level}
            onResult={handleTypingResult}
          />
        ) : isTypingMode || isClozeMode ? (
          <TypingCard
            key={cardKey}
            word={currentCard.word}
            translation={currentCard.translation}
            pronunciation={currentCard.pronunciation}
            category={currentCard.category}
            partOfSpeech={currentCard.part_of_speech}
            cefrLevel={currentCard.cefr_level}
            onResult={handleTypingResult}
          />
        ) : (
          <FlashCard
            key={cardKey}
            word={currentCard.word}
            translation={currentCard.translation}
            pronunciation={currentCard.pronunciation}
            example={currentCard.example_sentence}
            exampleTranslation={currentCard.example_translation}
            example2={currentCard.example_sentence_2}
            exampleTranslation2={currentCard.example_translation_2}
            songLyric={currentCard.song_lyric}
            songLyricTranslation={currentCard.song_lyric_translation}
            songTitle={currentCard.song_title}
            songArtist={currentCard.song_artist}
            cefrLevel={currentCard.cefr_level}
            onFlip={handleFlip}
          />
        )}
      </View>

      {/* Answer Buttons - Only show for flashcard mode when flipped */}
      {!isTypingMode && !isListeningMode && !isClozeMode && (
        <View
          style={[
            styles.answersContainer,
            { maxWidth: contentMaxWidth, width: '100%', alignSelf: 'center' },
            isShort && styles.answersContainerShort,
          ]}
        >
          {isFlipped ? (
            <AnswerButtons
              intervals={intervals}
              onAnswer={handleAnswer}
              isRetry={isRetry}
            />
          ) : (
            <Text style={styles.flipHint}>
              Toca la tarjeta para ver la respuesta
            </Text>
          )}
        </View>
      )}

      {/* Session Stats */}
      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{stats.correct}</Text>
          <Text style={styles.statLabel}>✓ Bien</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{stats.incorrect}</Text>
          <Text style={styles.statLabel}>✗ Mal</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{totalCards - currentIndex - 1}</Text>
          <Text style={styles.statLabel}>Restantes</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 18,
    color: '#6B7280',
  },
  emptyEmoji: {
    fontSize: 64,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    paddingHorizontal: 32,
    marginBottom: 24,
  },
  backButton: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  backButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  closeText: {
    fontSize: 20,
    color: '#6B7280',
  },
  progressContainer: {
    flex: 1,
  },
  cardContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  answersContainer: {
    paddingVertical: 24,
    minHeight: 100,
    justifyContent: 'center',
  },
  answersContainerShort: {
    paddingVertical: 10,
    minHeight: 72,
  },
  cardContainerShort: {
    paddingHorizontal: 12,
  },
  flipHint: {
    textAlign: 'center',
    fontSize: 16,
    color: '#9CA3AF',
  },
  statsBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 16,
    paddingBottom: 32,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1F2937',
  },
  statLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
  },
  modalEmoji: {
    fontSize: 64,
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 24,
  },
  summaryStats: {
    width: '100%',
    marginBottom: 24,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  summaryLabel: {
    fontSize: 16,
    color: '#6B7280',
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  correctValue: {
    color: '#10B981',
  },
  incorrectValue: {
    color: '#EF4444',
  },
  xpValue: {
    color: '#F59E0B',
  },
  finishButton: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
  },
  finishButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});

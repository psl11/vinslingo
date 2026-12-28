import React, { useState, useRef, useMemo, useEffect } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, LayoutChangeEvent, Animated, Easing, ScrollView } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { useSyncStore } from '../../stores/useSyncStore';
import { useAudio } from '../../hooks/useAudio';
import { TranslationBody } from '../vocabulary/TranslationBody';
import { ParticleHint } from '../vocabulary/ParticleHint';
import { analyzeTranslation } from '../../lib/vocabulary/translationParser';
import { anchorIcon, anchorIsSong, anchorCredit } from '../../lib/vocabulary/anchor';
import { formalSynonymLabel, separabilityNote } from '../../lib/vocabulary/phaveGrammar';
import { highlightRange } from '../../lib/utils/highlight';
import { openSpotifySearch } from '../../lib/utils/spotify';
import { colors, radius, spacing, fontSize, fontWeight } from '../../constants/theme';

interface FlashCardProps {
  word: string;
  translation: string;
  pronunciation?: string;
  pronunciationEs?: string; // respelling legible adaptado al español (kídni)
  audioUrl?: string;
  example?: string;
  exampleTranslation?: string;
  example2?: string;
  exampleTranslation2?: string;
  songLyric?: string;
  songLyricTranslation?: string;
  songTitle?: string;
  songArtist?: string;
  anchorType?: string; // 'song' | 'movie' | 'book' (null → canción)
  anchorYear?: number;
  formalSynonym?: string; // cognado latino formal (put off ≈ postpone)
  separability?: string; // 'separable' | 'inseparable' | 'intransitive'
  cefrLevel?: string;
  category?: string;
  // "Aprende con tu música": verso de una canción del usuario donde aparece la
  // palabra (con la forma exacta a resaltar), + título y artista.
  musicLine?: string | null;
  musicLineTranslation?: string | null;
  musicHighlight?: string | null;
  musicSong?: string | null;
  musicArtist?: string | null;
  // id de la palabra en `vocabulary`: habilita la chincheta (📌) del reverso para
  // guardarla en el listado personal. Sin él (p.ej. previews) no se muestra.
  vocabularyId?: string;
  onFlip?: (isFlipped: boolean) => void;
}

// Renderiza un verso resaltando en negrita la forma exacta que aparece (case-
// insensitive). Si no la encuentra, muestra el verso tal cual.
function HighlightedLine({ line, highlight }: { line: string; highlight?: string | null }) {
  const range = highlightRange(line, highlight);
  if (!range) return <Text style={styles.musicLineText}>“{line}”</Text>;
  const [start, end] = range;
  return (
    <Text style={styles.musicLineText}>
      “{line.slice(0, start)}
      <Text style={styles.musicLineBold}>{line.slice(start, end)}</Text>
      {line.slice(end)}”
    </Text>
  );
}

// Por debajo de esta escala la letra deja de leerse cómodamente.
const MIN_CONTENT_SCALE = 0.85;

export function FlashCard({
  word,
  translation,
  pronunciation,
  pronunciationEs,
  audioUrl,
  example,
  exampleTranslation,
  example2,
  exampleTranslation2,
  songLyric,
  songLyricTranslation,
  songTitle,
  songArtist,
  anchorType,
  anchorYear,
  formalSynonym,
  separability,
  cefrLevel,
  category,
  musicLine,
  musicLineTranslation,
  musicHighlight,
  musicSong,
  musicArtist,
  vocabularyId,
  onFlip,
}: FlashCardProps) {
  const anchorIconChar = anchorIcon(anchorType);
  const formalLabel = formalSynonymLabel(formalSynonym);
  const sepNote = separabilityNote(separability, word);
  const isSongAnchor = anchorIsSong(anchorType);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const { hapticsEnabled } = useSettingsStore();
  const isOnline = useSyncStore((s) => s.isOnline);
  const { playWord, playUrl } = useAudio();

  // La maquetación del reverso la resuelve <TranslationBody>. Aquí solo
  // necesitamos saber si es multi-acepción: en ese caso los ejemplos ya van
  // dentro de cada acepción, así que ocultamos los example_sentence(_2) de
  // abajo (que los duplican).
  const isMultiSense = useMemo(
    () => analyzeTranslation(translation).kind === 'senses',
    [translation]
  );
  const showBottomExamples = !isMultiSense && (!!example || !!example2);

  // Reverso denso (phrasal con varias acepciones, ejemplos y canción): si falta poco
  // para que quepa, se encoge un poco; si falta más, se deja a tamaño normal y se
  // hace scroll. Antes se encogía hasta la mitad: letra de 6-7pt y, con todo, el
  // primer significado quedaba cortado.
  // onLayout da el tamaño SIN la escala, así que la medida es estable y no oscila.
  const [contentScale, setContentScale] = useState(1);
  const [needsScroll, setNeedsScroll] = useState(false);
  // Invisible (pero medible) hasta la 1ª medición, para que no se vea encoger.
  const [measured, setMeasured] = useState(false);
  const availHeight = useRef(0);
  const contentHeight = useRef(0);
  const recomputeScale = () => {
    const avail = availHeight.current;
    const content = contentHeight.current;
    if (avail <= 0 || content <= 0) return;
    const fit = Math.min(1, avail / content);
    const scroll = fit < MIN_CONTENT_SCALE;
    const next = scroll ? 1 : fit;
    setNeedsScroll(scroll);
    setContentScale((prev) => (Math.abs(prev - next) > 0.005 ? next : prev));
    setMeasured(true);
  };
  const onAvailLayout = (e: LayoutChangeEvent) => {
    availHeight.current = e.nativeEvent.layout.height;
    recomputeScale();
  };
  const onContentLayout = (e: LayoutChangeEvent) => {
    contentHeight.current = e.nativeEvent.layout.height;
    recomputeScale();
  };

  // Estado de "guardada" (chincheta). Se consulta al montar/cambiar de palabra.
  useEffect(() => {
    if (!vocabularyId) return;
    let active = true;
    (async () => {
      try {
        const { isWordSaved } = await import('../../lib/services/savedWordsService');
        const saved = await isWordSaved(vocabularyId);
        if (active) setIsSaved(saved);
      } catch (err) {
        console.log('isWordSaved error:', err);
      }
    })();
    return () => {
      active = false;
    };
  }, [vocabularyId]);

  // Guardar/quitar de la lista personal. Optimista (marca la chincheta al
  // instante) y confirma con el estado real que devuelve el toggle; si la
  // escritura falla, revierte. stopPropagation para no voltear la tarjeta.
  const handleToggleSave = async (e?: any) => {
    e?.stopPropagation?.();
    if (!vocabularyId) return;
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    setIsSaved((prev) => !prev);
    try {
      const { toggleSavedWord } = await import('../../lib/services/savedWordsService');
      const nowSaved = await toggleSavedWord(vocabularyId);
      setIsSaved(nowSaved);
    } catch (err) {
      console.error('toggleSavedWord error:', err);
      setIsSaved((prev) => !prev); // revertir el optimista
    }
  };

  const handlePlayAudio = async () => {
    // El audio remoto (audioUrl) necesita red; offline caemos al TTS del
    // dispositivo (Web Speech), que funciona sin conexión.
    if (audioUrl && isOnline) {
      await playUrl(audioUrl);
    } else {
      await playWord(word);
    }
  };

  // Altavoz reutilizable para oír una frase/verso (TTS). stopPropagation para no
  // voltear la tarjeta al tocarlo (mismo patrón que el botón de Spotify).
  const Speak = ({ text }: { text: string }) => (
    <Pressable accessibilityRole="button"
      onPress={(e) => { (e as any)?.stopPropagation?.(); playWord(text); }}
      hitSlop={8}
      accessibilityLabel="Escuchar frase"
      style={styles.speakerBtn}
    >
      <Text style={styles.speakerIcon}>🔊</Text>
    </Pressable>
  );

  const openSpotify = (e: any, title?: string | null, artist?: string | null) => {
    e?.stopPropagation?.(); // evita que el toque también voltee la tarjeta
    openSpotifySearch(title, artist);
  };

  // Fundido sutil al voltear: la cara actual se desvanece (con micro-zoom), se
  // intercambia el contenido y la nueva cara aparece. Animated + native driver.
  const flipAnim = useRef(new Animated.Value(1)).current;
  const flipScale = flipAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] });
  const isAnimating = useRef(false);

  // NOTA: el volteo se deja SIEMPRE animado a propósito. react-native-web reporta
  // "reduce motion" de forma poco fiable (a veces true aunque el usuario no lo
  // tenga), y atar una interacción core a esa señal rompería el giro. El fundido
  // es sutil (280ms), no el tipo de movimiento que "reduce motion" debe eliminar.
  const handleFlip = () => {
    if (isAnimating.current) return; // evita solapar animaciones con toques rápidos
    isAnimating.current = true;
    if (hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    Animated.timing(flipAnim, {
      toValue: 0,
      duration: 120,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      const newFlipped = !isFlipped;
      setIsFlipped(newFlipped);
      onFlip?.(newFlipped);
      Animated.timing(flipAnim, {
        toValue: 1,
        duration: 160,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        isAnimating.current = false;
      });
    });
  };

  // Atajo de teclado (solo web/desktop): Espacio o Enter voltea la tarjeta del
  // anverso al reverso. Ya volteada, las valoraciones las maneja la pantalla de
  // estudio (1-4 / Espacio), así que aquí solo actuamos si NO está girada.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKeyDown = (e: KeyboardEvent) => {
      // 'S' guarda/quita de la lista personal (solo con la respuesta visible,
      // que es donde está la chincheta).
      if ((e.key === 's' || e.key === 'S') && isFlipped && vocabularyId) {
        e.preventDefault();
        handleToggleSave();
        return;
      }
      if (isFlipped) return;
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        handleFlip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlipped, vocabularyId]);

  return (
    <Pressable onPress={handleFlip} style={styles.container}>
      <Animated.View
        style={[styles.animatedFace, { opacity: flipAnim, transform: [{ scale: flipScale }] }]}
      >
      {!isFlipped ? (
        /* Front of card - ENGLISH word */
        <View style={[styles.card, styles.cardFront]}>
          <View style={styles.cardHeader}>
            <Text style={styles.languageLabel}>🇬🇧 INGLÉS</Text>
            <View style={styles.headerRight}>
              {cefrLevel && (
                <View style={styles.cefrBadge}>
                  <Text style={styles.cefrBadgeText}>{cefrLevel.toUpperCase()}</Text>
                </View>
              )}
              <Pressable accessibilityRole="button" accessibilityLabel="Escuchar pronunciación" onPress={handlePlayAudio} style={styles.audioButton}>
                <Text style={styles.audioIcon}>🔊</Text>
              </Pressable>
            </View>
          </View>
          <Text style={styles.wordText}>{word}</Text>
          {pronunciation && (
            <Text style={styles.pronunciationText}>{pronunciation}</Text>
          )}
          {pronunciationEs && (
            <Text style={styles.respellText}>{pronunciationEs}</Text>
          )}
        </View>
      ) : (
        /* Back of card - SPANISH translation */
        <View style={[styles.card, styles.cardBack]}>
          <View style={styles.cardHeader}>
            <Text style={styles.languageLabel}>🇪🇸 ESPAÑOL</Text>
            <View style={styles.headerRight}>
              {cefrLevel && (
                <View style={styles.cefrBadge}>
                  <Text style={styles.cefrBadgeText}>{cefrLevel.toUpperCase()}</Text>
                </View>
              )}
              {/* Chincheta: guarda la palabra en tu listado personal. Grisada =
                  sin guardar; sólida sobre fondo ámbar = guardada. */}
              {vocabularyId && (
                <Pressable accessibilityRole="button"
                  onPress={handleToggleSave}
                  hitSlop={10}
                  style={[styles.pinButton, isSaved && styles.pinButtonActive]}
                  accessibilityLabel={isSaved ? 'Quitar de guardadas' : 'Guardar palabra'}
                >
                  <Text style={[styles.pinIcon, !isSaved && styles.pinIconInactive]}>📌</Text>
                </Pressable>
              )}
            </View>
          </View>
          {/* La palabra estudiada, en grande arriba del reverso, para no perder
              de vista a qué se refiere el significado y los ejemplos. */}
          {/* La pronunciación (IPA + respelling) va solo en el anverso; en el
              reverso se omite para que la ficha respire. */}
          <Text style={styles.backWord} numberOfLines={2}>{word}</Text>
          <ScrollView
            style={styles.backContent}
            contentContainerStyle={styles.backContentInner}
            scrollEnabled={needsScroll}
            onLayout={onAvailLayout}
          >
            <View
              style={[styles.backInner, { transform: [{ scale: contentScale }], opacity: measured ? 1 : 0 }]}
              onLayout={onContentLayout}
            >
              <TranslationBody translation={translation} align="center" />

              <ParticleHint word={word} category={category} />

              {/* Mini-gramática del phrasal: sinónimo formal (cognado latino) y
                  separabilidad. SOLO en phrasals monosémicos: en un polisémico
                  (take off = despegar/quitarse/triunfar) tanto el sinónimo como
                  la separabilidad dependen de la acepción, así que un único
                  valor engañaría. */}
              {!isMultiSense && (formalLabel || sepNote) && (
                <View style={styles.phaveGrammar}>
                  {formalLabel && (
                    <Text style={styles.formalSynonym}>{formalLabel}</Text>
                  )}
                  {sepNote && (
                    <Text style={styles.separabilityNote}>📐 {sepNote}</Text>
                  )}
                </View>
              )}

              {/* Ejemplos sueltos (solo monosémicas) + ancla (canción/…) */}
              {(showBottomExamples || (songTitle && !musicLine)) && (
              <View style={styles.allExamplesContainer}>
                {/* Example 1 */}
                {showBottomExamples && example && (
                  <View style={styles.exampleItem}>
                    <View style={styles.exampleEnRow}>
                      <Text style={styles.exampleText}>"{example}"</Text>
                      <Speak text={example} />
                    </View>
                    {exampleTranslation && (
                      <Text style={styles.exampleTranslation}>"{exampleTranslation}"</Text>
                    )}
                  </View>
                )}

                {/* Example 2 */}
                {showBottomExamples && example2 && (
                  <View style={styles.exampleItem}>
                    <View style={styles.exampleEnRow}>
                      <Text style={styles.exampleText}>"{example2}"</Text>
                      <Speak text={example2} />
                    </View>
                    {exampleTranslation2 && (
                      <Text style={styles.exampleTranslation}>"{exampleTranslation2}"</Text>
                    )}
                  </View>
                )}

                {/* Ancla (canción con el phrasal en el título). Se oculta si hay
                    verso de TU música (musicLine): ese bloque es más personal y
                    evita mostrar dos tarjetas de canción a la vez. */}
                {songTitle && !musicLine && (
                  <View style={styles.songExampleItem}>
                    <Text style={styles.songIcon}>{anchorIconChar}</Text>
                    {songLyric && (
                      <Text style={styles.songLyricText}>"{songLyric}"</Text>
                    )}
                    {songLyric && songLyricTranslation && (
                      <Text style={styles.exampleTranslation}>"{songLyricTranslation}"</Text>
                    )}
                    <Text style={styles.songCredit}>
                      — {anchorCredit(songTitle, songArtist, anchorYear)}
                    </Text>
                    {isSongAnchor && isOnline && (
                      <Pressable accessibilityRole="button" onPress={(e) => openSpotify(e, songTitle, songArtist)} style={styles.spotifyButton}>
                        <Text style={styles.spotifyButtonText}>▶  Escuchar en Spotify</Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </View>
              )}

              {/* Verso de tu música donde aparece la palabra (con la forma exacta
                  en negrita) + canción y artista. Gancho de memoria: al escuchar
                  la canción te acuerdas de la expresión. */}
              {musicLine && (
                <View style={styles.musicContext}>
                  <Text style={styles.musicIcon}>🎵</Text>
                  <HighlightedLine line={musicLine} highlight={musicHighlight} />
                  {musicLineTranslation && (
                    <Text style={styles.exampleTranslation}>"{musicLineTranslation}"</Text>
                  )}
                  {(musicSong || musicArtist) && (
                    <Text style={styles.musicCredit}>
                      — {[musicSong, musicArtist].filter(Boolean).join(' · ')}
                    </Text>
                  )}
                  {(musicSong || musicArtist) && isOnline && (
                    <Pressable accessibilityRole="button" onPress={(e) => openSpotify(e, musicSong, musicArtist)} style={styles.spotifyButton}>
                      <Text style={styles.spotifyButtonText}>▶  Escuchar en Spotify</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          </ScrollView>
          {needsScroll && <Text style={styles.scrollHint}>Desliza para ver más ↓</Text>}
        </View>
      )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    flex: 1,
    alignSelf: 'center',
  },
  animatedFace: {
    flex: 1,
    width: '100%',
  },
  card: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    borderRadius: radius.lg,
    padding: spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  cardFront: {
    backgroundColor: colors.card,
  },
  cardBack: {
    backgroundColor: '#F0F9FF',
  },
  cardHeader: {
    position: 'absolute',
    top: spacing.lg,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  languageLabel: {
    fontSize: fontSize.base,
    fontWeight: fontWeight.semibold,
    color: colors.textSecondary,
  },
  exampleLabel: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  wordText: {
    fontSize: fontSize.displayLg,
    fontWeight: fontWeight.bold,
    color: '#1A1A1A',
    textAlign: 'center',
  },
  pronunciationText: {
    fontSize: fontSize.md,
    color: '#666666',
    marginTop: spacing.sm,
  },
  respellText: {
    fontSize: fontSize.base,
    color: colors.accentPurple,
    fontStyle: 'italic',
    marginTop: spacing.xxs,
  },
  cefrBadge: {
    backgroundColor: colors.primarySurface,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  cefrBadgeText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    color: colors.primary,
  },
  audioButton: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.primarySurface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pinButton: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pinButtonActive: {
    backgroundColor: colors.warningSurface,
  },
  pinIcon: {
    fontSize: fontSize.md,
  },
  pinIconInactive: {
    opacity: 0.35,
  },
  audioIcon: {
    fontSize: fontSize.xxl,
  },
  backWord: {
    marginTop: 40,
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: '#1A1A1A',
    textAlign: 'center',
  },
  backContent: {
    flex: 1,
    width: '100%',
    marginTop: spacing.sm,
  },
  backContentInner: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  backInner: {
    width: '100%',
    alignItems: 'center',
    // Encoger hacia arriba: así el bloque ocupa justo el hueco disponible.
    transformOrigin: 'top',
  },
  scrollHint: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: spacing.xs,
    marginBottom: -spacing.sm,
  },
  exampleContainer: {
    marginTop: spacing.xl,
    paddingTop: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: '#E5E5E5',
    width: '100%',
  },
  exampleText: {
    fontSize: fontSize.base,
    color: '#444444',
    fontStyle: 'italic',
    textAlign: 'center',
  },
  exampleTranslation: {
    fontSize: fontSize.xs,
    color: '#666666',
    marginTop: spacing.xxs,
    textAlign: 'center',
  },
  phaveGrammar: {
    width: '100%',
    marginTop: spacing.md,
    gap: spacing.sm,
    alignItems: 'center',
  },
  formalSynonym: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.accentPurple,
    textAlign: 'center',
  },
  separabilityNote: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 17,
  },
  allExamplesContainer: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: '#E5E5E5',
    width: '100%',
    gap: spacing.sm,
  },
  exampleItem: {
    width: '100%',
    paddingVertical: spacing.xs,
  },
  exampleEnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  speakerBtn: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  speakerIcon: {
    fontSize: fontSize.md,
  },
  songExampleItem: {
    width: '100%',
    // Padding vertical simétrico y generoso: mismo aire encima del 🎵 que debajo
    // del botón de Spotify.
    paddingVertical: spacing.lg,
    backgroundColor: colors.warningSurface,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  songIcon: {
    fontSize: fontSize.md,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  songLyricText: {
    fontSize: fontSize.sm,
    color: colors.warningText,
    fontStyle: 'italic',
    textAlign: 'center',
    fontWeight: fontWeight.medium,
  },
  songCredit: {
    fontSize: fontSize.xs,
    color: colors.warningTextSoft,
    textAlign: 'center',
    marginTop: spacing.sm,
    fontWeight: fontWeight.semibold,
  },
  musicContext: {
    width: '100%',
    marginTop: spacing.md,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.accentPurpleSurface,
    borderRadius: radius.sm,
  },
  musicIcon: {
    fontSize: fontSize.md,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  musicLineText: {
    fontSize: fontSize.sm,
    color: colors.accentPurple,
    fontStyle: 'italic',
    textAlign: 'center',
    lineHeight: 19,
  },
  musicLineBold: {
    fontWeight: fontWeight.bold,
    fontStyle: 'normal',
  },
  musicCredit: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.sm,
    fontWeight: fontWeight.semibold,
  },
  spotifyButton: {
    marginTop: spacing.md,
    alignSelf: 'center',
    backgroundColor: '#1DB954',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.xl,
  },
  spotifyButtonText: {
    color: colors.onPrimary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
});

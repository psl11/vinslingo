import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { colors, fontSize, fontWeight, radius, spacing } from '../../constants/theme';

interface CardShellProps {
  children: React.ReactNode;
  /** Botones de "seguir": quedan fijos abajo, siempre a la vista. */
  footer?: React.ReactNode;
  /** Etiqueta de la esquina superior izquierda. */
  title?: string;
  cefrLevel?: string;
  /** Resultado: tiñe la tarjeta. */
  tone?: 'correct' | 'close' | 'wrong';
}

const TONES = {
  correct: colors.successSurface,
  close: colors.closeSurface,
  wrong: colors.dangerSurfaceSoft,
};

/**
 * Marco común de las tarjetas de ejercicio. El contenido va centrado y, si no cabe
 * (explicación larga, pantalla baja como la del iPhone Duo), hace scroll dentro de
 * la tarjeta. Antes se salía por arriba y por abajo: tapaba la cabecera y dejaba
 * "Continuar" fuera de la pantalla.
 */
export function CardShell({ children, footer, title, cefrLevel, tone }: CardShellProps) {
  const { isShort } = useResponsiveLayout();
  return (
    <View style={[styles.container, isShort && styles.containerShort]}>
      <View style={[styles.card, tone && { backgroundColor: TONES[tone] }]}>
        {(title || cefrLevel) && (
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            {cefrLevel && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{cefrLevel.toUpperCase()}</Text>
              </View>
            )}
          </View>
        )}
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {footer && <View style={styles.footer}>{footer}</View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    flex: 0.85,
    alignSelf: 'center',
  },
  containerShort: {
    flex: 1,
  },
  card: {
    flex: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  title: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.textSecondary,
  },
  badge: {
    backgroundColor: colors.primarySurface,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  badgeText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    color: colors.primary,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.md,
  },
  footer: {
    paddingHorizontal: spacing.xxl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
});

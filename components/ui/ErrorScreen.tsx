import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { PressableScale } from './PressableScale';
import { colors, radius, spacing, fontSize, fontWeight, layout } from '../../constants/theme';

// Lo que se ve si una pantalla falla al pintarse. Sin esto React desmonta la app
// entera y queda en blanco, sin forma de salir en una PWA instalada (no hay botón
// de recargar). Los repasos ya están en SQLite, así que reintentar no pierde nada.
export function ErrorScreen({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={styles.container}>
      <Text style={styles.emoji}>😵</Text>
      <Text style={styles.title}>Algo ha fallado</Text>
      <Text style={styles.text}>Tu progreso está guardado. Vuelve a intentarlo.</Text>
      <PressableScale style={styles.button} onPress={retry}>
        <Text style={styles.buttonText}>Reintentar</Text>
      </PressableScale>
      <Text style={styles.detail} numberOfLines={3}>
        {error.message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
    backgroundColor: colors.screen,
  },
  emoji: { fontSize: fontSize.hero, marginBottom: spacing.lg },
  title: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.textPrimary },
  text: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.xxl,
  },
  button: {
    backgroundColor: colors.primary,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xxxl,
    borderRadius: radius.md,
  },
  buttonText: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.onPrimary },
  detail: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    textAlign: 'center',
    marginTop: spacing.xxl,
    maxWidth: layout.studyMaxWidth,
  },
});

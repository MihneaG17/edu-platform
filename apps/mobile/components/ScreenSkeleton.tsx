import { useTheme } from '@/context/ThemeContext';
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

export function ScreenSkeleton({ cards = 3 }: { cards?: number }) {
  const { colors } = useTheme();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 700,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={styles.container}>
      {Array.from({ length: cards }).map((_, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: pulse,
              height: idx === 0 ? 156 : 112,
            },
          ]}
        >
          <View style={[styles.barShort, { backgroundColor: colors.surfaceAlt }]} />
          <View style={[styles.barLong, { backgroundColor: colors.surfaceAlt }]} />
          <View style={[styles.barMed, { backgroundColor: colors.surfaceAlt }]} />
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    gap: 14,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 12,
    justifyContent: 'center',
  },
  barShort: { height: 12, width: '38%', borderRadius: 6 },
  barLong: { height: 16, width: '84%', borderRadius: 8 },
  barMed: { height: 12, width: '62%', borderRadius: 6 },
});

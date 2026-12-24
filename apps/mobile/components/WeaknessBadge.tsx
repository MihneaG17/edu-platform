import { useTheme } from '@/context/ThemeContext';
import { StyleSheet, Text, View } from 'react-native';

interface WeaknessBadgeProps {
  label: string;
  occurrences?: number;
  tone?: 'amber' | 'indigo' | 'neutral';
}

export function WeaknessBadge({
  label,
  occurrences,
  tone = 'amber',
}: WeaknessBadgeProps) {
  const { colors } = useTheme();

  const palette =
    tone === 'indigo'
      ? { bg: colors.indigoBg, border: colors.indigoBorder, text: colors.indigoText }
      : tone === 'neutral'
        ? { bg: colors.surfaceAlt, border: colors.border, text: colors.textSecondary }
        : { bg: colors.amberBg, border: colors.amberBorder, text: colors.amberText };

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.label, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
      {typeof occurrences === 'number' && occurrences > 0 && (
        <View style={[styles.countPill, { borderColor: palette.border }]}>
          <Text style={[styles.countText, { color: palette.text }]}>
            ×{occurrences}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '100%',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  countPill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    borderWidth: 1,
  },
  countText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
});

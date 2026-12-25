import { useTheme } from '@/context/ThemeContext';
import { formatConceptLabel } from '@/lib/formatters';
import type { WeaknessStat } from '@/lib/types';
import { StyleSheet, Text, View } from 'react-native';

interface WeaknessesBarChartProps {
  items: WeaknessStat[];
  maxItems?: number;
}

export function WeaknessesBarChart({
  items,
  maxItems = 8,
}: WeaknessesBarChartProps) {
  const { colors } = useTheme();
  const visible = items.slice(0, maxItems);

  if (visible.length === 0) {
    return (
      <Text style={[styles.emptyText, { color: colors.muted }]}>
        Nu au fost detectate puncte vulnerabile în analizele AI pentru acest filtru.
      </Text>
    );
  }

  return (
    <View style={styles.list}>
      {visible.map((item) => {
        const pct = Math.max(0, Math.min(100, Math.round(item.affected_percentage)));
        const barColor =
          pct >= 40 ? '#EF4444' : pct >= 20 ? '#F59E0B' : '#3B82F6';
        const pillStyle =
          pct >= 40
            ? { bg: colors.roseBg, border: colors.roseBorder, text: colors.roseText }
            : pct >= 20
              ? { bg: colors.amberBg, border: colors.amberBorder, text: colors.amberText }
              : { bg: colors.indigoBg, border: colors.indigoBorder, text: colors.indigoText };

        return (
          <View key={item.weakness} style={styles.row}>
            <View style={styles.topLine}>
              <Text
                style={[styles.label, { color: colors.text }]}
                numberOfLines={1}
              >
                {formatConceptLabel(item.weakness)}
              </Text>
              <View
                style={[
                  styles.pctPill,
                  { backgroundColor: pillStyle.bg, borderColor: pillStyle.border },
                ]}
              >
                <Text style={[styles.pctText, { color: pillStyle.text }]}>
                  {pct}%
                </Text>
              </View>
            </View>

            <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
              <View
                style={[
                  styles.fill,
                  {
                    backgroundColor: barColor,
                    width: `${Math.max(4, pct)}%`,
                  },
                ]}
              />
            </View>

            <Text style={[styles.meta, { color: colors.muted }]}>
              {item.affected_students_count}{' '}
              {item.affected_students_count === 1 ? 'elev afectat' : 'elevi afectați'}{' '}
              • {item.occurrences}{' '}
              {item.occurrences === 1 ? 'apariție' : 'apariții'}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14 },
  emptyText: { fontSize: 13.5, lineHeight: 20 },
  row: { gap: 6 },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: { flex: 1, fontSize: 13.5, fontWeight: '700' },
  pctPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  pctText: { fontSize: 11.5, fontWeight: '800' },
  track: {
    height: 9,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
  meta: { fontSize: 11.5 },
});

import { useTheme } from '@/context/ThemeContext';
import type { ErrorDistributionItem } from '@/lib/types';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

const ERROR_COLORS: Record<string, string> = {
  accepted: '#10B981',
  wrong_answer: '#EF4444',
  compilation_error: '#F59E0B',
  time_limit_exceeded: '#F97316',
  runtime_error: '#E11D48',
};

interface ErrorDistributionChartProps {
  items: ErrorDistributionItem[];
}

export function ErrorDistributionChart({ items }: ErrorDistributionChartProps) {
  const { colors } = useTheme();

  const nonZero = items.filter((item) => item.count > 0);
  const total = nonZero.reduce((sum, item) => sum + item.count, 0);

  if (total === 0) {
    return (
      <Text style={[styles.emptyText, { color: colors.muted }]}>
        Nu există încă submisii înregistrate pentru acest filtru.
      </Text>
    );
  }

  const size = 164;
  const strokeWidth = 24;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  let cumulativeFraction = 0;

  return (
    <View style={styles.wrapper}>
      <View style={styles.chartRow}>
        <View style={styles.donutBox}>
          <Svg width={size} height={size}>
            <G rotation={-90} origin={`${center}, ${center}`}>
              <Circle
                cx={center}
                cy={center}
                r={radius}
                stroke={colors.surfaceAlt}
                strokeWidth={strokeWidth}
                fill="none"
              />
              {nonZero.map((item) => {
                const fraction = item.count / total;
                const segmentLength = Math.max(2, fraction * circumference);
                const strokeDashoffset = -cumulativeFraction * circumference;
                cumulativeFraction += fraction;

                const strokeColor = ERROR_COLORS[item.status] ?? colors.indigoSolid;

                return (
                  <Circle
                    key={item.status}
                    cx={center}
                    cy={center}
                    r={radius}
                    stroke={strokeColor}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${segmentLength} ${circumference}`}
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="butt"
                    fill="none"
                  />
                );
              })}
            </G>
          </Svg>

          <View style={styles.centerOverlay} pointerEvents="none">
            <Text style={[styles.centerValue, { color: colors.text }]}>{total}</Text>
            <Text style={[styles.centerLabel, { color: colors.muted }]}>
              submisii
            </Text>
          </View>
        </View>

        <View style={styles.legend}>
          {nonZero.map((item) => {
            const dotColor = ERROR_COLORS[item.status] ?? colors.indigoSolid;
            return (
              <View key={item.status} style={styles.legendRow}>
                <View style={[styles.dot, { backgroundColor: dotColor }]} />
                <View style={styles.legendTextWrap}>
                  <Text
                    style={[styles.legendLabel, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                  <Text style={[styles.legendMeta, { color: colors.muted }]}>
                    {item.count} ({item.percentage}%)
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 12 },
  emptyText: { fontSize: 13.5, lineHeight: 20 },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  donutBox: {
    width: 164,
    height: 164,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerValue: { fontSize: 24, fontWeight: '900' },
  centerLabel: { fontSize: 11, fontWeight: '600' },
  legend: {
    flex: 1,
    gap: 10,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendTextWrap: { flex: 1 },
  legendLabel: { fontSize: 12.5, fontWeight: '700' },
  legendMeta: { fontSize: 11.5 },
});

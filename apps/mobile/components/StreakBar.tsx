import { useTheme } from '@/context/ThemeContext';
import { getDayOfMonth, getWeekdayInitialRo } from '@/lib/formatters';
import type { ActivityCalendarDay } from '@/lib/types';
import { Check } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

interface StreakBarProps {
  days: ActivityCalendarDay[];
  showScores?: boolean;
}

export function StreakBar({ days, showScores = false }: StreakBarProps) {
  const { colors } = useTheme();

  // Split into rows of 7 so both 7-day and 14-day calendars stay evenly aligned
  const rows: ActivityCalendarDay[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    rows.push(days.slice(i, i + 7));
  }

  const todayDate = days[days.length - 1]?.date;

  return (
    <View style={styles.wrapper}>
      {rows.map((row, rowIdx) => (
        <View key={rowIdx} style={styles.row}>
          {row.map((day) => {
            const isToday = day.date === todayDate;
            return (
              <View key={day.date} style={styles.dayCol}>
                <Text style={[styles.weekday, { color: colors.muted }]}>
                  {getWeekdayInitialRo(day.date)}
                </Text>
                <View
                  style={[
                    styles.circle,
                    day.completed
                      ? {
                          backgroundColor: colors.emeraldSolid,
                          borderColor: colors.emeraldSolid,
                        }
                      : {
                          backgroundColor: colors.surfaceAlt,
                          borderColor: isToday ? colors.text : colors.border,
                          borderWidth: isToday ? 1.5 : 1,
                        },
                  ]}
                >
                  {day.completed ? (
                    <Check size={15} color="#FFFFFF" strokeWidth={3} />
                  ) : (
                    <Text
                      style={[
                        styles.dayNum,
                        { color: isToday ? colors.text : colors.muted },
                      ]}
                    >
                      {getDayOfMonth(day.date)}
                    </Text>
                  )}
                </View>
                {showScores && (
                  <Text style={[styles.scoreMini, { color: colors.muted }]}>
                    {day.completed && day.score !== null && day.total_questions !== null
                      ? `${day.score}/${day.total_questions}`
                      : '·'}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  weekday: {
    fontSize: 11,
    fontWeight: '600',
  },
  circle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNum: {
    fontSize: 12,
    fontWeight: '700',
  },
  scoreMini: {
    fontSize: 10,
    fontWeight: '600',
  },
});

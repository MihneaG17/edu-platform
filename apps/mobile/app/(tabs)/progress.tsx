import { ScreenSkeleton } from '@/components/ScreenSkeleton';
import { StreakBar } from '@/components/StreakBar';
import { useTheme } from '@/context/ThemeContext';
import { fetchQuizHistory } from '@/lib/api';
import { formatShortDateRo } from '@/lib/formatters';
import type {
  ConceptMasteryItem,
  QuizHistoryResponse,
  QuizSummary,
} from '@/lib/types';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Flame,
  History,
  RefreshCw,
  Target,
  TrendingUp,
  WifiOff,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ProgressScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [data, setData] = useState<QuizHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async (isPull = false) => {
    if (isPull) setRefreshing(true);
    setError(null);

    try {
      const res = await fetchQuizHistory();
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nu am putut încărca istoricul de progres.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadHistory(false);
    }, [loadHistory])
  );

  function handleOpenQuiz(quiz: QuizSummary) {
    if (quiz.status === 'completed') {
      router.push(`/quiz/${quiz.id}?mode=review` as Href);
    } else {
      router.push('/quiz/daily' as Href);
    }
  }

  function getMasteryVisual(status: ConceptMasteryItem['status']) {
    if (status === 'remediated') {
      return {
        label: 'Consolidat',
        barColor: colors.emeraldSolid,
        bg: colors.emeraldBg,
        border: colors.emeraldBorder,
        text: colors.emeraldText,
      };
    }
    if (status === 'in_progress') {
      return {
        label: 'În exersare',
        barColor: colors.amberSolid,
        bg: colors.amberBg,
        border: colors.amberBorder,
        text: colors.amberText,
      };
    }
    return {
      label: 'De aprofundat',
      barColor: colors.roseSolid,
      bg: colors.roseBg,
      border: colors.roseBorder,
      text: colors.roseText,
    };
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      {loading && !data ? (
        <ScreenSkeleton cards={3} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadHistory(true)}
              tintColor={colors.text}
            />
          }
        >
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Progres</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>
              Evoluția conceptelor și istoricul quiz-urilor tale zilnice
            </Text>
          </View>

          {error && (
            <View
              style={[
                styles.errorBanner,
                { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
              ]}
            >
              <WifiOff size={18} color={colors.roseSolid} />
              <Text style={[styles.errorText, { color: colors.roseText }]}>
                {error}
              </Text>
              <Pressable
                onPress={() => void loadHistory(true)}
                hitSlop={8}
                style={[styles.retryChip, { borderColor: colors.roseBorder }]}
              >
                <RefreshCw size={13} color={colors.roseText} />
              </Pressable>
            </View>
          )}

          {/* KPI Summary Row */}
          <View style={styles.kpiRow}>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Flame size={18} color={colors.amberSolid} />
              <Text style={[styles.kpiValue, { color: colors.text }]}>
                {data?.summary.current_streak ?? 0}
              </Text>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>
                Zile streak
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <CheckCircle2 size={18} color={colors.emeraldSolid} />
              <Text style={[styles.kpiValue, { color: colors.text }]}>
                {data?.summary.total_completed_quizzes ?? 0}
              </Text>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>
                Quiz-uri
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <TrendingUp size={18} color={colors.indigoSolid} />
              <Text style={[styles.kpiValue, { color: colors.text }]}>
                {data?.summary.overall_accuracy_pct ?? 0}%
              </Text>
              <Text style={[styles.kpiLabel, { color: colors.muted }]}>
                Acuratețe
              </Text>
            </View>
          </View>

          {/* 14-Day Streak Calendar */}
          {data && data.streak_calendar.length > 0 && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.sectionHeader}>
                <Calendar size={17} color={colors.indigoSolid} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Calendar ultimele 14 zile
                </Text>
              </View>
              <StreakBar days={data.streak_calendar} showScores />
            </View>
          )}

          {/* Concept Mastery */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              <Target size={17} color={colors.amberSolid} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Evoluția conceptelor
              </Text>
            </View>

            {data && data.concept_mastery.length > 0 ? (
              <View style={styles.masteryList}>
                {data.concept_mastery.map((item) => {
                  const vis = getMasteryVisual(item.status);
                  return (
                    <View key={item.tag} style={styles.masteryItem}>
                      <View style={styles.masteryTop}>
                        <Text
                          style={[styles.masteryName, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {item.label}
                        </Text>
                        <View
                          style={[
                            styles.statusPill,
                            { backgroundColor: vis.bg, borderColor: vis.border },
                          ]}
                        >
                          <Text style={[styles.statusPillText, { color: vis.text }]}>
                            {vis.label}
                          </Text>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.progressTrack,
                          { backgroundColor: colors.surfaceAlt },
                        ]}
                      >
                        <View
                          style={[
                            styles.progressFill,
                            {
                              backgroundColor: vis.barColor,
                              width: `${Math.max(6, item.accuracy_pct)}%`,
                            },
                          ]}
                        />
                      </View>

                      <Text style={[styles.masteryMeta, { color: colors.muted }]}>
                        {item.accuracy_pct}% corect ({item.correct}/{item.answered}{' '}
                        întrebări)
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text style={[styles.emptyText, { color: colors.muted }]}>
                Finalizează primul tău Quiz al Zilei pentru a urmări remedierea
                conceptelor vulnerabile.
              </Text>
            )}
          </View>

          {/* Quiz History List */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              <History size={17} color={colors.muted} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Istoric quiz-uri
              </Text>
            </View>

            {data && data.quizzes.length > 0 ? (
              <View style={styles.historyList}>
                {data.quizzes.map((quiz, idx) => {
                  const isCompleted = quiz.status === 'completed';
                  return (
                    <Pressable
                      key={quiz.id}
                      onPress={() => handleOpenQuiz(quiz)}
                      style={({ pressed }) => [
                        styles.historyRow,
                        {
                          borderTopColor: colors.border,
                          borderTopWidth: idx > 0 ? 1 : 0,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <View style={styles.historyMain}>
                        <View style={styles.historyTopLine}>
                          <Text style={[styles.historyDate, { color: colors.text }]}>
                            {formatShortDateRo(quiz.quiz_date)}
                          </Text>
                          <Text style={[styles.langTag, { color: colors.muted }]}>
                            {quiz.coding_language === 'python' ? 'Python' : 'C++'}
                          </Text>
                        </View>
                        <Text
                          style={[styles.historyConcepts, { color: colors.muted }]}
                          numberOfLines={1}
                        >
                          {quiz.target_weaknesses.map((w) => w.label).join(' • ') ||
                            'Antrenament general'}
                        </Text>
                      </View>

                      <View style={styles.historyRight}>
                        {isCompleted ? (
                          <>
                            <Text style={[styles.historyScore, { color: colors.text }]}>
                              {quiz.score}/{quiz.total_questions}
                            </Text>
                            <Text
                              style={[
                                styles.historyXp,
                                { color: colors.emeraldText },
                              ]}
                            >
                              +{quiz.xp_awarded} XP
                            </Text>
                          </>
                        ) : (
                          <Text
                            style={[styles.inProgressTag, { color: colors.amberText }]}
                          >
                            În curs ({quiz.answered_count}/{quiz.total_questions})
                          </Text>
                        )}
                      </View>

                      <ChevronRight size={16} color={colors.muted} />
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={[styles.emptyText, { color: colors.muted }]}>
                Nu ai încă quiz-uri în istoric. Începe antrenamentul de azi din tab-ul
                Acasă!
              </Text>
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    padding: 20,
    paddingBottom: 32,
    gap: 16,
  },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, marginTop: 2 },

  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  errorText: { flex: 1, fontSize: 13, fontWeight: '500' },
  retryChip: {
    width: 30,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 4,
  },
  kpiValue: { fontSize: 22, fontWeight: '900' },
  kpiLabel: { fontSize: 11.5, fontWeight: '600' },

  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: { fontSize: 15.5, fontWeight: '700' },
  emptyText: { fontSize: 13.5, lineHeight: 20 },

  masteryList: { gap: 14 },
  masteryItem: { gap: 6 },
  masteryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  masteryName: { flex: 1, fontSize: 14, fontWeight: '700' },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPillText: { fontSize: 11, fontWeight: '700' },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  masteryMeta: { fontSize: 12 },

  historyList: { gap: 2 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 10,
  },
  historyMain: { flex: 1, gap: 3 },
  historyTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyDate: { fontSize: 14, fontWeight: '700' },
  langTag: { fontSize: 11.5, fontWeight: '600' },
  historyConcepts: { fontSize: 12 },
  historyRight: { alignItems: 'flex-end', gap: 2 },
  historyScore: { fontSize: 15, fontWeight: '800' },
  historyXp: { fontSize: 11.5, fontWeight: '700' },
  inProgressTag: { fontSize: 12, fontWeight: '700' },
});

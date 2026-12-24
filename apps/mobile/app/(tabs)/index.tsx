import { ScreenSkeleton } from '@/components/ScreenSkeleton';
import { StreakBar } from '@/components/StreakBar';
import { WeaknessBadge } from '@/components/WeaknessBadge';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { fetchMobileProfileSummary, fetchNotifications } from '@/lib/api';
import { formatDueDateRo } from '@/lib/formatters';
import type {
  AssignmentNotificationItem,
  MobileProfileSummaryResponse,
} from '@/lib/types';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  Play,
  RefreshCw,
  Sparkles,
  Target,
  WifiOff,
  Zap,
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

export default function HomeScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { profile, refreshProfile } = useAuth();

  const [summary, setSummary] = useState<MobileProfileSummaryResponse | null>(null);
  const [assignments, setAssignments] = useState<AssignmentNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (isPullRefresh = false) => {
    if (isPullRefresh) {
      setRefreshing(true);
    }
    setError(null);

    try {
      const [summaryData, notifData] = await Promise.all([
        fetchMobileProfileSummary(),
        fetchNotifications().catch(() => ({ unread_count: 0, notifications: [] })),
      ]);

      setSummary(summaryData);
      setAssignments(
        notifData.notifications.filter((item) => !item.is_completed).slice(0, 3)
      );
      if (isPullRefresh) {
        void refreshProfile();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nu am putut încărca datele. Verifică conexiunea.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshProfile]);

  useFocusEffect(
    useCallback(() => {
      void loadData(false);
    }, [loadData])
  );

  const firstName =
    summary?.profile.first_name?.trim() ||
    profile?.first_name?.trim() ||
    'Elev';
  const streak = summary?.profile.current_streak ?? profile?.current_streak ?? 0;
  const xp = summary?.profile.xp_points ?? profile?.xp_points ?? 0;
  const preferredLang =
    summary?.profile.preferred_language ??
    (profile?.preferred_language === 'python' ? 'python' : 'cpp');
  const todayQuiz = summary?.today_quiz ?? null;
  const activeWeaknesses = summary?.active_weaknesses ?? [];
  const last7Days = summary?.last_7_days ?? [];

  const focusPreviewText =
    activeWeaknesses.length > 0
      ? `Azi exersăm: ${activeWeaknesses
          .slice(0, 2)
          .map((w) => w.label)
          .join(' • ')}`
      : `5 întrebări scurte în ${preferredLang === 'python' ? 'Python 3' : 'C++17'} — fără tastare de cod`;

  const quizStatus = todayQuiz?.status ?? 'not_started';

  function handleOpenDailyQuiz() {
    if (todayQuiz && todayQuiz.status === 'completed') {
      router.push(`/quiz/${todayQuiz.id}?mode=review` as Href);
      return;
    }
    router.push('/quiz/daily' as Href);
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      {loading && !summary ? (
        <ScreenSkeleton cards={4} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadData(true)}
              tintColor={colors.text}
            />
          }
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={[styles.greeting, { color: colors.text }]}>
                Salut, {firstName}!
              </Text>
              <Text style={[styles.subGreeting, { color: colors.muted }]}>
                EduCode AI • Micro-learning zilnic
              </Text>
            </View>

            <View style={styles.pillsRow}>
              <View
                style={[
                  styles.statPill,
                  { backgroundColor: colors.amberBg, borderColor: colors.amberBorder },
                ]}
              >
                <Flame size={15} color={colors.amberSolid} />
                <Text style={[styles.statPillText, { color: colors.amberText }]}>
                  {streak}
                </Text>
              </View>

              <View
                style={[
                  styles.statPill,
                  { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder },
                ]}
              >
                <Zap size={15} color={colors.indigoSolid} />
                <Text style={[styles.statPillText, { color: colors.indigoText }]}>
                  {xp} XP
                </Text>
              </View>
            </View>
          </View>

          {/* Error Banner */}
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
                onPress={() => void loadData(true)}
                hitSlop={8}
                style={[styles.retryChip, { borderColor: colors.roseBorder }]}
              >
                <RefreshCw size={13} color={colors.roseText} />
              </Pressable>
            </View>
          )}

          {/* Hero Card: Quiz-ul Zilei */}
          <View
            style={[
              styles.heroCard,
              {
                backgroundColor: colors.surface,
                borderColor:
                  quizStatus === 'completed' ? colors.emeraldBorder : colors.border,
              },
            ]}
          >
            <View style={styles.heroTopRow}>
              <View
                style={[
                  styles.heroTag,
                  quizStatus === 'completed'
                    ? {
                        backgroundColor: colors.emeraldBg,
                        borderColor: colors.emeraldBorder,
                      }
                    : {
                        backgroundColor: colors.indigoBg,
                        borderColor: colors.indigoBorder,
                      },
                ]}
              >
                {quizStatus === 'completed' ? (
                  <CheckCircle2 size={14} color={colors.emeraldSolid} />
                ) : (
                  <Sparkles size={14} color={colors.indigoSolid} />
                )}
                <Text
                  style={[
                    styles.heroTagText,
                    {
                      color:
                        quizStatus === 'completed'
                          ? colors.emeraldText
                          : colors.indigoText,
                    },
                  ]}
                >
                  {quizStatus === 'completed'
                    ? 'Completat azi'
                    : quizStatus === 'in_progress'
                      ? 'În curs de rezolvare'
                      : 'Quiz-ul Zilei • ~3 min'}
                </Text>
              </View>

              <Text style={[styles.langChip, { color: colors.muted }]}>
                {preferredLang === 'python' ? 'Python 3' : 'C++17'}
              </Text>
            </View>

            {quizStatus === 'completed' && todayQuiz ? (
              <>
                <View style={styles.completedScoreRow}>
                  <Text style={[styles.completedScore, { color: colors.text }]}>
                    {todayQuiz.score} / {todayQuiz.total_questions}
                  </Text>
                  <View
                    style={[
                      styles.xpEarnedBadge,
                      {
                        backgroundColor: colors.emeraldBg,
                        borderColor: colors.emeraldBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.xpEarnedText, { color: colors.emeraldText }]}>
                      +{todayQuiz.xp_awarded} XP
                    </Text>
                  </View>
                </View>
                <Text style={[styles.heroSubtitle, { color: colors.muted }]}>
                  Excelent! Ți-ai păstrat streak-ul activ pentru azi. Poți revizui
                  oricând explicațiile fiecărei întrebări.
                </Text>
                <Pressable
                  onPress={handleOpenDailyQuiz}
                  style={({ pressed }) => [
                    styles.secondaryCta,
                    {
                      borderColor: colors.borderStrong,
                      backgroundColor: colors.surfaceAlt,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.secondaryCtaText, { color: colors.text }]}>
                    Revizuiește răspunsurile
                  </Text>
                  <ArrowRight size={16} color={colors.text} />
                </Pressable>
              </>
            ) : quizStatus === 'in_progress' && todayQuiz ? (
              <>
                <Text style={[styles.heroTitle, { color: colors.text }]}>
                  Continuă antrenamentul de azi
                </Text>
                <Text style={[styles.heroSubtitle, { color: colors.muted }]}>
                  Ai răspuns la {todayQuiz.answered_count} din{' '}
                  {todayQuiz.total_questions} întrebări (scor curent:{' '}
                  {todayQuiz.score}).
                </Text>

                <View
                  style={[styles.progressTrack, { backgroundColor: colors.surfaceAlt }]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: colors.indigoSolid,
                        width: `${Math.round(
                          (todayQuiz.answered_count /
                            Math.max(1, todayQuiz.total_questions)) *
                            100
                        )}%`,
                      },
                    ]}
                  />
                </View>

                <Pressable
                  onPress={handleOpenDailyQuiz}
                  style={({ pressed }) => [
                    styles.primaryCta,
                    { backgroundColor: colors.primaryBg, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Play size={16} color={colors.primaryText} fill={colors.primaryText} />
                  <Text style={[styles.primaryCtaText, { color: colors.primaryText }]}>
                    Continuă Quiz-ul ({todayQuiz.answered_count}/{todayQuiz.total_questions})
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={[styles.heroTitle, { color: colors.text }]}>
                  Antrenament personalizat
                </Text>
                <Text style={[styles.heroSubtitle, { color: colors.muted }]}>
                  {focusPreviewText}
                </Text>

                <Pressable
                  onPress={handleOpenDailyQuiz}
                  style={({ pressed }) => [
                    styles.primaryCta,
                    { backgroundColor: colors.primaryBg, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Play size={16} color={colors.primaryText} fill={colors.primaryText} />
                  <Text style={[styles.primaryCtaText, { color: colors.primaryText }]}>
                    Începe Quiz-ul Zilei (3 min)
                  </Text>
                </Pressable>
              </>
            )}
          </View>

          {/* Active AI Weaknesses from Web */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              {activeWeaknesses.length > 0 ? (
                <Target size={17} color={colors.amberSolid} />
              ) : (
                <Compass size={17} color={colors.indigoSolid} />
              )}
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                {activeWeaknesses.length > 0
                  ? 'Pe ce ne concentrăm azi'
                  : 'Mod explorare'}
              </Text>
            </View>

            {activeWeaknesses.length > 0 ? (
              <>
                <Text style={[styles.sectionDesc, { color: colors.muted }]}>
                  Lacune identificate automat de Agentul AI din sesiunile tale web din
                  ultimele 14 zile:
                </Text>
                <View style={styles.badgesWrap}>
                  {activeWeaknesses.slice(0, 4).map((item) => (
                    <WeaknessBadge
                      key={item.tag}
                      label={item.label}
                      occurrences={item.occurrences}
                      tone="amber"
                    />
                  ))}
                </View>
              </>
            ) : (
              <Text style={[styles.sectionDesc, { color: colors.muted }]}>
                Nu ai încă lacune raportate de pe platforma web în ultimele 14 zile.
                Quiz-ul de azi va exersa conceptele clasei tale și bazele algoritmicii!
              </Text>
            )}
          </View>

          {/* 7-Day Streak Strip */}
          {last7Days.length > 0 && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.sectionHeaderBetween}>
                <View style={styles.sectionHeader}>
                  <Flame size={17} color={colors.amberSolid} />
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Activitate ultimele 7 zile
                  </Text>
                </View>
                <Text style={[styles.miniCaption, { color: colors.muted }]}>
                  {last7Days.filter((d) => d.completed).length}/7 zile
                </Text>
              </View>
              <StreakBar days={last7Days} />
            </View>
          )}

          {/* Active Web Assignments Reminder */}
          {assignments.length > 0 && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.sectionHeaderBetween}>
                <View style={styles.sectionHeader}>
                  <BookOpen size={17} color={colors.indigoSolid} />
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Teme active pe web
                  </Text>
                </View>
                <Text style={[styles.miniCaption, { color: colors.muted }]}>
                  Rezolvă pe web
                </Text>
              </View>

              <View style={styles.assignmentList}>
                {assignments.map((a) => {
                  const dueText = formatDueDateRo(a.due_date);
                  return (
                    <View
                      key={a.id}
                      style={[
                        styles.assignmentItem,
                        { backgroundColor: colors.bg, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.assignmentMain}>
                        <Text
                          style={[styles.assignmentTitle, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {a.title}
                        </Text>
                        <Text
                          style={[styles.assignmentMeta, { color: colors.muted }]}
                          numberOfLines={1}
                        >
                          {a.classroom_name} • {a.solved_count}/{a.total_problems}{' '}
                          probleme rezolvate
                        </Text>
                      </View>

                      {dueText && (
                        <View
                          style={[
                            styles.dueBadge,
                            a.is_overdue
                              ? {
                                  backgroundColor: colors.roseBg,
                                  borderColor: colors.roseBorder,
                                }
                              : {
                                  backgroundColor: colors.surfaceAlt,
                                  borderColor: colors.border,
                                },
                          ]}
                        >
                          <Clock
                            size={11}
                            color={a.is_overdue ? colors.roseText : colors.muted}
                          />
                          <Text
                            style={[
                              styles.dueText,
                              { color: a.is_overdue ? colors.roseText : colors.muted },
                            ]}
                          >
                            {a.is_overdue ? 'Depășit' : dueText}
                          </Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          )}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerLeft: { flex: 1 },
  greeting: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  subGreeting: { fontSize: 12.5, marginTop: 2 },
  pillsRow: { flexDirection: 'row', gap: 8 },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  statPillText: { fontSize: 13, fontWeight: '800' },

  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  errorText: { flex: 1, fontSize: 13, fontWeight: '500', lineHeight: 18 },
  retryChip: {
    width: 30,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  heroTagText: { fontSize: 12, fontWeight: '700' },
  langChip: { fontSize: 12, fontWeight: '700' },
  heroTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  heroSubtitle: { fontSize: 14, lineHeight: 20 },

  completedScoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 2,
  },
  completedScore: { fontSize: 32, fontWeight: '900', letterSpacing: -0.8 },
  xpEarnedBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  xpEarnedText: { fontSize: 13, fontWeight: '800' },

  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },

  primaryCta: {
    marginTop: 4,
    minHeight: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryCtaText: { fontSize: 15, fontWeight: '700' },
  secondaryCta: {
    marginTop: 4,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryCtaText: { fontSize: 14, fontWeight: '700' },

  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: { fontSize: 15.5, fontWeight: '700' },
  sectionDesc: { fontSize: 13, lineHeight: 19 },
  miniCaption: { fontSize: 12, fontWeight: '600' },
  badgesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  assignmentList: { gap: 10 },
  assignmentItem: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  assignmentMain: { flex: 1, gap: 2 },
  assignmentTitle: { fontSize: 14, fontWeight: '700' },
  assignmentMeta: { fontSize: 12 },
  dueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  dueText: { fontSize: 11, fontWeight: '700' },
});

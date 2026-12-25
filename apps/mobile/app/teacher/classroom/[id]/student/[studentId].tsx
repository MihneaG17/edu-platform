import { ScreenSkeleton } from '@/components/ScreenSkeleton';
import { SubmissionAnalysisModal } from '@/components/teacher/SubmissionAnalysisModal';
import { WeaknessBadge } from '@/components/WeaknessBadge';
import { useTheme } from '@/context/ThemeContext';
import { fetchStudentReport } from '@/lib/api';
import {
  formatConceptLabel,
  formatShortDateRo,
  getInitials,
} from '@/lib/formatters';
import type { StudentReportPayload } from '@/lib/types';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Flame,
  Lightbulb,
  RefreshCw,
  Sparkles,
  Target,
  WifiOff,
  Zap,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function TeacherStudentReportScreen() {
  const router = useRouter();
  const { id, studentId } = useLocalSearchParams<{
    id: string;
    studentId: string;
  }>();
  const { colors } = useTheme();

  const [data, setData] = useState<StudentReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(
    null
  );

  const loadReport = useCallback(
    async (isPull = false) => {
      if (!id || !studentId) return;
      if (isPull) setRefreshing(true);
      setError(null);

      try {
        const res = await fetchStudentReport(id, studentId);
        setData(res);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Nu am putut încărca raportul elevului.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id, studentId]
  );

  useEffect(() => {
    void loadReport(false);
  }, [loadReport]);

  const student = data?.student;
  const fullName = student
    ? [student.first_name, student.last_name].filter(Boolean).join(' ').trim() ||
      student.email ||
      'Elev'
    : 'Raport elev';

  function statusVisual(status: string) {
    if (status === 'accepted') {
      return {
        label: 'Rezolvată',
        bg: colors.emeraldBg,
        border: colors.emeraldBorder,
        text: colors.emeraldText,
      };
    }
    if (status === 'partial') {
      return {
        label: 'Parțial',
        bg: colors.amberBg,
        border: colors.amberBorder,
        text: colors.amberText,
      };
    }
    if (status === 'failed') {
      return {
        label: 'Nerezolvată',
        bg: colors.roseBg,
        border: colors.roseBorder,
        text: colors.roseText,
      };
    }
    return {
      label: 'Neîncercată',
      bg: colors.surfaceAlt,
      border: colors.border,
      text: colors.muted,
    };
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Header */}
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          style={[
            styles.iconBtn,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <ArrowLeft size={18} color={colors.text} />
        </Pressable>

        <View style={styles.topTitleWrap}>
          <Text style={[styles.topTitle, { color: colors.text }]} numberOfLines={1}>
            {fullName}
          </Text>
          <Text style={[styles.topSub, { color: colors.muted }]} numberOfLines={1}>
            {data?.classroom.name ?? 'Raport AI elev'}
          </Text>
        </View>

        <Pressable
          onPress={() => void loadReport(true)}
          hitSlop={10}
          style={[
            styles.iconBtn,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <RefreshCw size={16} color={colors.text} />
        </Pressable>
      </View>

      {loading && !data ? (
        <ScreenSkeleton cards={4} />
      ) : error && !data ? (
        <View style={styles.centerErr}>
          <WifiOff size={28} color={colors.roseSolid} />
          <Text style={[styles.errTitle, { color: colors.text }]}>{error}</Text>
          <Pressable
            onPress={() => void loadReport(true)}
            style={[styles.retryBtn, { backgroundColor: colors.primaryBg }]}
          >
            <Text style={[styles.retryBtnText, { color: colors.primaryText }]}>
              Reîncearcă
            </Text>
          </Pressable>
        </View>
      ) : data && student ? (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadReport(true)}
              tintColor={colors.text}
            />
          }
        >
          {/* Student Identity + Gamification */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.identityRow}>
              <View style={[styles.avatar, { backgroundColor: colors.primaryBg }]}>
                <Text style={[styles.avatarText, { color: colors.primaryText }]}>
                  {getInitials(student.first_name, student.last_name, student.email)}
                </Text>
              </View>
              <View style={styles.identityInfo}>
                <Text style={[styles.name, { color: colors.text }]}>
                  {fullName}
                </Text>
                <Text style={[styles.email, { color: colors.muted }]}>
                  {student.email}
                </Text>
                <View style={styles.pillsRow}>
                  <View
                    style={[
                      styles.miniPill,
                      {
                        backgroundColor: colors.indigoBg,
                        borderColor: colors.indigoBorder,
                      },
                    ]}
                  >
                    <Zap size={12} color={colors.indigoSolid} />
                    <Text
                      style={[styles.miniPillText, { color: colors.indigoText }]}
                    >
                      {student.xp_points ?? 0} XP
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.miniPill,
                      {
                        backgroundColor: colors.amberBg,
                        borderColor: colors.amberBorder,
                      },
                    ]}
                  >
                    <Flame size={12} color={colors.amberSolid} />
                    <Text
                      style={[styles.miniPillText, { color: colors.amberText }]}
                    >
                      {student.current_streak ?? 0} zile
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Student Summary KPIs */}
            <View style={[styles.kpiGrid, { borderTopColor: colors.border }]}>
              <View style={[styles.kpiBox, { backgroundColor: colors.bg }]}>
                <Text style={[styles.kpiVal, { color: colors.emeraldText }]}>
                  {data.summary.solved_problems}/{data.summary.total_problems}
                </Text>
                <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                  Rezolvate
                </Text>
              </View>
              <View style={[styles.kpiBox, { backgroundColor: colors.bg }]}>
                <Text style={[styles.kpiVal, { color: colors.text }]}>
                  {data.summary.avg_score}p
                </Text>
                <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                  Scor mediu
                </Text>
              </View>
              <View style={[styles.kpiBox, { backgroundColor: colors.bg }]}>
                <Text style={[styles.kpiVal, { color: colors.amberText }]}>
                  {data.summary.total_hints_used}
                </Text>
                <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                  Indicii AI
                </Text>
              </View>
              <View style={[styles.kpiBox, { backgroundColor: colors.bg }]}>
                <Text style={[styles.kpiVal, { color: colors.indigoText }]}>
                  {data.summary.self_correction_rate !== null
                    ? `${data.summary.self_correction_rate}%`
                    : '—'}
                </Text>
                <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                  Auto-corectare
                </Text>
              </View>
            </View>
          </View>

          {/* Personal Weaknesses */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              <Target size={17} color={colors.amberSolid} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Profil lacune personale
              </Text>
            </View>

            {data.weaknesses.length === 0 ? (
              <Text style={[styles.mutedText, { color: colors.muted }]}>
                Nu au fost identificate lacune recurente pentru acest elev.
              </Text>
            ) : (
              <View style={styles.tagsWrap}>
                {data.weaknesses.map((w) => (
                  <WeaknessBadge
                    key={w.weakness}
                    label={formatConceptLabel(w.weakness)}
                    occurrences={w.occurrences}
                    tone="amber"
                  />
                ))}
              </View>
            )}
          </View>

          {/* Recent AI Session Analyses */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              <Sparkles size={17} color={colors.indigoSolid} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Rezumate Agent AI ({data.recent_analyses.length})
              </Text>
            </View>

            {data.recent_analyses.length === 0 ? (
              <Text style={[styles.mutedText, { color: colors.muted }]}>
                Nu există încă analize AI finalizate pentru acest elev.
              </Text>
            ) : (
              <View style={styles.listGap}>
                {data.recent_analyses.map((a) => (
                  <Pressable
                    key={a.submission_id}
                    onPress={() => setSelectedSubmissionId(a.submission_id)}
                    style={({ pressed }) => [
                      styles.analysisCard,
                      {
                        backgroundColor: colors.bg,
                        borderColor: colors.border,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <View style={styles.analysisTop}>
                      <Text
                        style={[styles.analysisProb, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {a.problem_name}
                      </Text>
                      <Text style={[styles.analysisScore, { color: colors.muted }]}>
                        {a.score}p • {formatShortDateRo(a.created_at)}
                      </Text>
                    </View>

                    {a.teacher_summary && (
                      <Text style={[styles.analysisBody, { color: colors.text }]}>
                        {a.teacher_summary}
                      </Text>
                    )}

                    {a.recommended_focus && (
                      <View
                        style={[
                          styles.focusBox,
                          {
                            backgroundColor: colors.indigoBg,
                            borderColor: colors.indigoBorder,
                          },
                        ]}
                      >
                        <Lightbulb size={14} color={colors.indigoSolid} />
                        <Text
                          style={[styles.focusText, { color: colors.indigoText }]}
                        >
                          {a.recommended_focus}
                        </Text>
                      </View>
                    )}

                    <View style={styles.analysisFooter}>
                      <Text style={[styles.viewLink, { color: colors.indigoText }]}>
                        Vezi cod & telemetrie
                      </Text>
                      <ChevronRight size={14} color={colors.indigoSolid} />
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          {/* Problem History */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              <BookOpen size={17} color={colors.muted} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Istoric probleme ({data.problem_history.length})
              </Text>
            </View>

            <View style={styles.listGap}>
              {data.problem_history.map((item) => {
                const vis = statusVisual(item.status);
                const clickable = Boolean(item.latest_submission_id);
                return (
                  <Pressable
                    key={item.problem_id}
                    disabled={!clickable}
                    onPress={() =>
                      item.latest_submission_id &&
                      setSelectedSubmissionId(item.latest_submission_id)
                    }
                    style={({ pressed }) => [
                      styles.probRow,
                      {
                        backgroundColor: colors.bg,
                        borderColor: colors.border,
                        opacity: pressed && clickable ? 0.75 : 1,
                      },
                    ]}
                  >
                    <View style={styles.probMain}>
                      <Text
                        style={[styles.probName, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {item.problem_name}
                      </Text>
                      <Text style={[styles.probMeta, { color: colors.muted }]}>
                        {item.best_score !== null
                          ? `${item.best_score}/${item.max_score}p`
                          : 'Neîncercată'}{' '}
                        • {item.attempts_count} încercări
                      </Text>
                    </View>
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
                    {clickable && <ChevronRight size={15} color={colors.muted} />}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </ScrollView>
      ) : null}

      <SubmissionAnalysisModal
        submissionId={selectedSubmissionId}
        onClose={() => setSelectedSubmissionId(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitleWrap: { flex: 1 },
  topTitle: { fontSize: 16.5, fontWeight: '800' },
  topSub: { fontSize: 12, marginTop: 1 },

  centerErr: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  errTitle: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryBtnText: { fontSize: 14, fontWeight: '700' },

  content: {
    padding: 18,
    paddingBottom: 40,
    gap: 16,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 18, fontWeight: '800' },
  identityInfo: { flex: 1, gap: 3 },
  name: { fontSize: 17.5, fontWeight: '800' },
  email: { fontSize: 12.5 },
  pillsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  miniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  miniPillText: { fontSize: 11.5, fontWeight: '700' },

  kpiGrid: {
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kpiBox: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 12,
    padding: 11,
    alignItems: 'center',
    gap: 2,
  },
  kpiVal: { fontSize: 18, fontWeight: '800' },
  kpiLbl: { fontSize: 11.5, fontWeight: '600' },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 15.5, fontWeight: '800' },
  mutedText: { fontSize: 13.5, lineHeight: 20 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  listGap: { gap: 10 },

  analysisCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    gap: 8,
  },
  analysisTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  analysisProb: { flex: 1, fontSize: 14.5, fontWeight: '800' },
  analysisScore: { fontSize: 11.5, fontWeight: '600' },
  analysisBody: { fontSize: 13.5, lineHeight: 20 },
  focusBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  focusText: { flex: 1, fontSize: 12.5, lineHeight: 18, fontWeight: '600' },
  analysisFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
    marginTop: 2,
  },
  viewLink: { fontSize: 12, fontWeight: '700' },

  probRow: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  probMain: { flex: 1, gap: 2 },
  probName: { fontSize: 14, fontWeight: '700' },
  probMeta: { fontSize: 12 },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPillText: { fontSize: 11, fontWeight: '700' },
});

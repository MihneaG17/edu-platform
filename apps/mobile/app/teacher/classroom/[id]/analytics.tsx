import { ScreenSkeleton } from '@/components/ScreenSkeleton';
import { ErrorDistributionChart } from '@/components/teacher/ErrorDistributionChart';
import { SubmissionAnalysisModal } from '@/components/teacher/SubmissionAnalysisModal';
import { WeaknessesBarChart } from '@/components/teacher/WeaknessesBarChart';
import { WeaknessBadge } from '@/components/WeaknessBadge';
import { useTheme } from '@/context/ThemeContext';
import { fetchClassroomAnalytics } from '@/lib/api';
import { formatConceptLabel } from '@/lib/formatters';
import type { ClassroomAnalyticsPayload, MatrixCell } from '@/lib/types';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Grid,
  Lightbulb,
  PieChart,
  RefreshCw,
  Sparkles,
  Target,
  WifiOff,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type ScopeFilter =
  | { type: 'all' }
  | { type: 'custom' }
  | { type: 'assignment'; assignmentId: string };

function formatDuration(sec: number | null): string {
  if (sec === null || Number.isNaN(sec)) return '—';
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return mins === 0 ? `${rem}s` : `${mins}m ${String(rem).padStart(2, '0')}s`;
}

export default function TeacherAnalyticsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();

  const [data, setData] = useState<ClassroomAnalyticsPayload | null>(null);
  const [filter, setFilter] = useState<ScopeFilter>({ type: 'all' });
  const [loading, setLoading] = useState(true);
  const [loadingScope, setLoadingScope] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(
    null
  );

  const loadAnalytics = useCallback(
    async (nextFilter: ScopeFilter, mode: 'initial' | 'scope' | 'pull') => {
      if (!id) return;
      if (mode === 'initial') setLoading(true);
      if (mode === 'scope') setLoadingScope(true);
      if (mode === 'pull') setRefreshing(true);
      setError(null);

      try {
        const res = await fetchClassroomAnalytics(
          id,
          nextFilter.type === 'assignment'
            ? { assignmentId: nextFilter.assignmentId }
            : nextFilter.type === 'custom'
              ? { scope: 'custom' }
              : undefined
        );
        setData(res);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Nu am putut încărca analizele clasei.'
        );
      } finally {
        setLoading(false);
        setLoadingScope(false);
        setRefreshing(false);
      }
    },
    [id]
  );

  useEffect(() => {
    void loadAnalytics({ type: 'all' }, 'initial');
  }, [loadAnalytics]);

  function handleSelectFilter(nextFilter: ScopeFilter) {
    setFilter(nextFilter);
    void loadAnalytics(nextFilter, 'scope');
  }

  function getCellVisual(cell: MatrixCell) {
    if (cell.status === 'accepted') {
      return {
        bg: colors.emeraldBg,
        border: colors.emeraldBorder,
        text: colors.emeraldText,
        label: `${cell.best_score ?? cell.max_score}`,
      };
    }
    if (cell.status === 'partial') {
      return {
        bg: colors.amberBg,
        border: colors.amberBorder,
        text: colors.amberText,
        label: `${cell.best_score ?? 0}`,
      };
    }
    if (cell.status === 'failed') {
      return {
        bg: colors.roseBg,
        border: colors.roseBorder,
        text: colors.roseText,
        label: `${cell.best_score ?? 0}`,
      };
    }
    return {
      bg: colors.surfaceAlt,
      border: colors.border,
      text: colors.muted,
      label: '—',
    };
  }

  const kpis = data?.kpis;
  const topWeakness = data?.top_weaknesses[0] ?? null;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Top Header */}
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
            Analiză AI Clasă
          </Text>
          <Text style={[styles.topSub, { color: colors.muted }]} numberOfLines={1}>
            {data?.classroom.name ?? 'Se încarcă...'}
          </Text>
        </View>

        {loadingScope ? (
          <ActivityIndicator size="small" color={colors.indigoSolid} />
        ) : (
          <Pressable
            onPress={() => void loadAnalytics(filter, 'pull')}
            hitSlop={10}
            style={[
              styles.iconBtn,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            <RefreshCw size={16} color={colors.text} />
          </Pressable>
        )}
      </View>

      {loading && !data ? (
        <ScreenSkeleton cards={4} />
      ) : error && !data ? (
        <View style={styles.centerErr}>
          <WifiOff size={28} color={colors.roseSolid} />
          <Text style={[styles.errTitle, { color: colors.text }]}>{error}</Text>
          <Pressable
            onPress={() => void loadAnalytics(filter, 'initial')}
            style={[styles.retryBtn, { backgroundColor: colors.primaryBg }]}
          >
            <Text style={[styles.retryBtnText, { color: colors.primaryText }]}>
              Reîncearcă
            </Text>
          </Pressable>
        </View>
      ) : data && kpis ? (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadAnalytics(filter, 'pull')}
              tintColor={colors.text}
            />
          }
        >
          {/* Scope Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            <Pressable
              onPress={() => handleSelectFilter({ type: 'all' })}
              style={[
                styles.filterPill,
                filter.type === 'all'
                  ? {
                      backgroundColor: colors.primaryBg,
                      borderColor: colors.primaryBg,
                    }
                  : {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  {
                    color:
                      filter.type === 'all' ? colors.primaryText : colors.text,
                  },
                ]}
              >
                Toate ({kpis.problems_count})
              </Text>
            </Pressable>

            {data.custom_problems_count > 0 && (
              <Pressable
                onPress={() => handleSelectFilter({ type: 'custom' })}
                style={[
                  styles.filterPill,
                  filter.type === 'custom'
                    ? {
                        backgroundColor: colors.primaryBg,
                        borderColor: colors.primaryBg,
                      }
                    : {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    {
                      color:
                        filter.type === 'custom'
                          ? colors.primaryText
                          : colors.text,
                    },
                  ]}
                >
                  Custom ({data.custom_problems_count})
                </Text>
              </Pressable>
            )}

            {data.assignments.map((a) => {
              const active =
                filter.type === 'assignment' && filter.assignmentId === a.id;
              return (
                <Pressable
                  key={a.id}
                  onPress={() =>
                    handleSelectFilter({ type: 'assignment', assignmentId: a.id })
                  }
                  style={[
                    styles.filterPill,
                    active
                      ? {
                          backgroundColor: colors.primaryBg,
                          borderColor: colors.primaryBg,
                        }
                      : {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                        },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { color: active ? colors.primaryText : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    Temă: {a.title}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {error && (
            <View
              style={[
                styles.errorBanner,
                { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
              ]}
            >
              <Text style={[styles.errorBannerText, { color: colors.roseText }]}>
                {error}
              </Text>
            </View>
          )}

          {/* KPI Grid (6 cards) */}
          <View style={styles.kpiGrid}>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiVal, { color: colors.text }]}>
                {kpis.active_students_count}/{kpis.students_count}
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                Elevi activi
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiVal, { color: colors.emeraldText }]}>
                {kpis.acceptance_rate}%
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                Rată rezolvare
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiVal, { color: colors.text }]}>
                {kpis.avg_score}p
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                Scor mediu
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiVal, { color: colors.text }]}>
                {kpis.avg_attempts_to_accept ?? '—'}
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                Medie încercări
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiVal, { color: colors.indigoText }]}>
                {kpis.self_correction_rate !== null
                  ? `${kpis.self_correction_rate}%`
                  : '—'}
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                Auto-corectare
              </Text>
            </View>

            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiVal, { color: colors.amberText }]}>
                {kpis.avg_tutor_hints_per_problem}
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.muted }]}>
                Indicii AI / prob.
              </Text>
            </View>
          </View>

          {/* Most Vulnerable Concept Highlight */}
          {topWeakness && (
            <View
              style={[
                styles.alertHighlight,
                { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
              ]}
            >
              <AlertTriangle size={18} color={colors.roseSolid} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.alertTitle, { color: colors.roseText }]}>
                  Cel mai vulnerabil concept:{' '}
                  {formatConceptLabel(topWeakness.weakness)}
                </Text>
                <Text style={[styles.alertSub, { color: colors.text }]}>
                  {topWeakness.affected_percentage}% dintre elevii clasei (
                  {topWeakness.affected_students_count} elevi,{' '}
                  {topWeakness.occurrences} apariții în analizele AI)
                </Text>
              </View>
            </View>
          )}

          {/* Chart 1: Top Weaknesses Bar Chart */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              <BarChart3 size={17} color={colors.roseSolid} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Top Puncte Vulnerabile ale Clasei
              </Text>
            </View>
            <WeaknessesBarChart items={data.top_weaknesses} />
          </View>

          {/* Chart 2: Error Distribution Donut Chart */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              <PieChart size={17} color={colors.indigoSolid} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Distribuția Tipurilor de Erori
              </Text>
            </View>
            <ErrorDistributionChart items={data.error_distribution} />
          </View>

          {/* Teaching Recommendations Panel */}
          {(data.teaching_recommendations.priority_weaknesses.length > 0 ||
            data.teaching_recommendations.ai_focus_highlights.length > 0) && (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.indigoBorder,
                },
              ]}
            >
              <View style={styles.sectionHeader}>
                <Lightbulb size={17} color={colors.indigoSolid} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Unde să insiști la următoarea oră
                </Text>
              </View>

              {data.teaching_recommendations.priority_weaknesses.length > 0 && (
                <View style={styles.tagsWrap}>
                  {data.teaching_recommendations.priority_weaknesses.map((w) => (
                    <WeaknessBadge
                      key={w.weakness}
                      label={`${formatConceptLabel(w.weakness)} (${w.affected_percentage}%)`}
                      tone="indigo"
                    />
                  ))}
                </View>
              )}

              {data.teaching_recommendations.ai_focus_highlights
                .slice(0, 4)
                .map((tip, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.tipRow,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <Sparkles size={14} color={colors.indigoSolid} />
                    <Text style={[styles.tipText, { color: colors.text }]}>
                      {tip}
                    </Text>
                  </View>
                ))}
            </View>
          )}

          {/* Students at Risk */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              <AlertTriangle size={17} color={colors.amberSolid} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Elevi care necesită atenție ({data.students_at_risk.length})
              </Text>
            </View>

            {data.students_at_risk.length === 0 ? (
              <View style={styles.okRow}>
                <CheckCircle2 size={16} color={colors.emeraldSolid} />
                <Text style={[styles.mutedText, { color: colors.muted }]}>
                  Niciun elev semnalat la risc momentan.
                </Text>
              </View>
            ) : (
              <View style={styles.listGap}>
                {data.students_at_risk.map((st) => {
                  const fullName =
                    [st.first_name, st.last_name].filter(Boolean).join(' ').trim() ||
                    st.email ||
                    'Elev';
                  return (
                    <Pressable
                      key={st.id}
                      onPress={() =>
                        router.push(
                          `/teacher/classroom/${id}/student/${st.id}` as Href
                        )
                      }
                      style={({ pressed }) => [
                        styles.riskItem,
                        {
                          backgroundColor: colors.bg,
                          borderColor: colors.border,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <View style={styles.riskHeader}>
                        <Text style={[styles.riskName, { color: colors.text }]}>
                          {fullName}
                        </Text>
                        <View style={styles.riskScoreWrap}>
                          <Text
                            style={[styles.riskScore, { color: colors.roseText }]}
                          >
                            {st.avg_score}p
                          </Text>
                          <ChevronRight size={15} color={colors.muted} />
                        </View>
                      </View>
                      <Text style={[styles.riskMeta, { color: colors.muted }]}>
                        {st.solved_count}/{st.attempted_count} rezolvate •{' '}
                        {st.reasons.join(' • ')}
                      </Text>
                      {st.top_weaknesses.length > 0 && (
                        <View style={styles.tagsWrap}>
                          {st.top_weaknesses.slice(0, 3).map((w) => (
                            <WeaknessBadge
                              key={w}
                              label={formatConceptLabel(w)}
                              tone="amber"
                            />
                          ))}
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {/* Problem Performance Stats */}
          {data.problem_stats.length > 0 && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.sectionHeader}>
                <Target size={17} color={colors.emeraldSolid} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Performanță pe problemă ({data.problem_stats.length})
                </Text>
              </View>

              <View style={styles.listGap}>
                {data.problem_stats.map((p) => (
                  <View
                    key={p.id}
                    style={[
                      styles.probStatCard,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.probStatTop}>
                      <Text
                        style={[styles.probStatName, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {p.name}
                      </Text>
                      <Text
                        style={[
                          styles.probPassRate,
                          {
                            color:
                              p.pass_rate >= 70
                                ? colors.emeraldText
                                : p.pass_rate >= 40
                                  ? colors.amberText
                                  : colors.roseText,
                          },
                        ]}
                      >
                        {p.pass_rate}%
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.miniTrack,
                        { backgroundColor: colors.surfaceAlt },
                      ]}
                    >
                      <View
                        style={[
                          styles.miniFill,
                          {
                            width: `${Math.max(4, p.pass_rate)}%`,
                            backgroundColor:
                              p.pass_rate >= 70
                                ? colors.emeraldSolid
                                : p.pass_rate >= 40
                                  ? colors.amberSolid
                                  : colors.roseSolid,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.probStatMeta, { color: colors.muted }]}>
                      {p.solved_students_count}/{p.attempted_students_count}{' '}
                      rezolvat • {p.avg_attempts} încercări medii •{' '}
                      {formatDuration(p.avg_duration_sec)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Interactive Matrix: Elevi × Probleme */}
          {data.matrix.problems.length > 0 && data.matrix.rows.length > 0 && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.sectionHeader}>
                <Grid size={17} color={colors.indigoSolid} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Matrice Elevi × Probleme
                </Text>
              </View>
              <Text style={[styles.matrixHint, { color: colors.muted }]}>
                Apasă pe orice celulă colorată pentru cod, telemetrie și rezumatul AI,
                sau pe numele elevului pentru raportul lui complet.
              </Text>

              <ScrollView horizontal showsHorizontalScrollIndicator>
                <View>
                  {/* Header Row */}
                  <View
                    style={[
                      styles.matrixRow,
                      { borderBottomColor: colors.border, borderBottomWidth: 1 },
                    ]}
                  >
                    <View style={styles.matrixStudentCol}>
                      <Text style={[styles.matrixHeadText, { color: colors.muted }]}>
                        Elev
                      </Text>
                    </View>
                    {data.matrix.problems.map((prob, pIdx) => (
                      <View key={prob.id} style={styles.matrixCellCol}>
                        <Text
                          style={[styles.matrixHeadText, { color: colors.muted }]}
                          numberOfLines={1}
                        >
                          P{pIdx + 1}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {/* Student Rows */}
                  {data.matrix.rows.map((row) => {
                    const name =
                      [row.student.first_name, row.student.last_name]
                        .filter(Boolean)
                        .join(' ')
                        .trim() ||
                      row.student.email ||
                      'Elev';

                    return (
                      <View
                        key={row.student.id}
                        style={[
                          styles.matrixRow,
                          { borderBottomColor: colors.border, borderBottomWidth: 1 },
                        ]}
                      >
                        <Pressable
                          onPress={() =>
                            router.push(
                              `/teacher/classroom/${id}/student/${row.student.id}` as Href
                            )
                          }
                          style={styles.matrixStudentCol}
                        >
                          <Text
                            style={[styles.matrixStudentName, { color: colors.text }]}
                            numberOfLines={1}
                          >
                            {name}
                          </Text>
                          <Text
                            style={[styles.matrixStudentSub, { color: colors.muted }]}
                          >
                            {row.solved_count}/{data.matrix.problems.length}
                          </Text>
                        </Pressable>

                        {row.cells.map((cell) => {
                          const vis = getCellVisual(cell);
                          const clickable = Boolean(cell.latest_submission_id);
                          return (
                            <View key={cell.problem_id} style={styles.matrixCellCol}>
                              <Pressable
                                disabled={!clickable}
                                onPress={() =>
                                  cell.latest_submission_id &&
                                  setSelectedSubmissionId(cell.latest_submission_id)
                                }
                                style={({ pressed }) => [
                                  styles.matrixCellBox,
                                  {
                                    backgroundColor: vis.bg,
                                    borderColor: vis.border,
                                    opacity: pressed && clickable ? 0.7 : 1,
                                  },
                                ]}
                              >
                                <Text
                                  style={[styles.matrixCellText, { color: vis.text }]}
                                >
                                  {vis.label}
                                </Text>
                                {cell.has_analysis && (
                                  <View
                                    style={[
                                      styles.aiDot,
                                      { backgroundColor: colors.indigoSolid },
                                    ]}
                                  />
                                )}
                              </Pressable>
                            </View>
                          );
                        })}
                      </View>
                    );
                  })}
                </View>
              </ScrollView>

              {/* Matrix Problem Legend */}
              <View style={styles.matrixLegend}>
                {data.matrix.problems.map((p, idx) => (
                  <Text
                    key={p.id}
                    style={[styles.matrixLegendItem, { color: colors.muted }]}
                    numberOfLines={1}
                  >
                    P{idx + 1}: {p.name}
                  </Text>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      ) : null}

      {/* Submission AI Analysis Modal */}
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
  filterRow: { gap: 8, paddingVertical: 2 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 220,
  },
  filterText: { fontSize: 12.5, fontWeight: '700' },

  errorBanner: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorBannerText: { fontSize: 13, fontWeight: '600' },

  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    width: '31%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 3,
  },
  kpiVal: { fontSize: 19, fontWeight: '900' },
  kpiLbl: { fontSize: 11, fontWeight: '600', textAlign: 'center' },

  alertHighlight: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  alertTitle: { fontSize: 13.5, fontWeight: '800' },
  alertSub: { fontSize: 12.5, lineHeight: 18, marginTop: 2 },

  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 15.5, fontWeight: '800', flex: 1 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tipRow: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  tipText: { flex: 1, fontSize: 13, lineHeight: 19 },

  okRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mutedText: { fontSize: 13 },
  listGap: { gap: 10 },

  riskItem: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  riskHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  riskName: { fontSize: 14.5, fontWeight: '700', flex: 1 },
  riskScoreWrap: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  riskScore: { fontSize: 13.5, fontWeight: '800' },
  riskMeta: { fontSize: 12, lineHeight: 17 },

  probStatCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 7,
  },
  probStatTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  probStatName: { flex: 1, fontSize: 14, fontWeight: '700' },
  probPassRate: { fontSize: 13.5, fontWeight: '800' },
  miniTrack: { height: 7, borderRadius: 999, overflow: 'hidden' },
  miniFill: { height: '100%', borderRadius: 999 },
  probStatMeta: { fontSize: 11.5 },

  matrixHint: { fontSize: 12, lineHeight: 17 },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  matrixStudentCol: {
    width: 136,
    paddingRight: 10,
  },
  matrixCellCol: {
    width: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matrixHeadText: { fontSize: 11.5, fontWeight: '800' },
  matrixStudentName: { fontSize: 13, fontWeight: '700' },
  matrixStudentSub: { fontSize: 11 },
  matrixCellBox: {
    width: 48,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matrixCellText: { fontSize: 12, fontWeight: '800' },
  aiDot: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  matrixLegend: { gap: 3, paddingTop: 4 },
  matrixLegendItem: { fontSize: 11.5 },
});

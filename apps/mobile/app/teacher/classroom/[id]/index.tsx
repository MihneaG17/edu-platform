import { ScreenSkeleton } from '@/components/ScreenSkeleton';
import { WeaknessBadge } from '@/components/WeaknessBadge';
import { useTheme } from '@/context/ThemeContext';
import { fetchClassroomWorkspace } from '@/lib/api';
import {
  formatConceptLabel,
  formatDueDateRo,
  formatShortDateRo,
  getInitials,
} from '@/lib/formatters';
import type {
  ClassroomMaterialItem,
  ClassroomWorkspaceResponse,
} from '@/lib/types';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  ChevronRight,
  Clock,
  FileText,
  RefreshCw,
  Share2,
  Users,
  WifiOff,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type WorkspaceTab = 'assignments' | 'materials' | 'students';

export default function TeacherClassroomScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();

  const [data, setData] = useState<ClassroomWorkspaceResponse | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('assignments');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedMaterial, setSelectedMaterial] =
    useState<ClassroomMaterialItem | null>(null);

  const loadWorkspace = useCallback(
    async (isPull = false) => {
      if (!id) return;
      if (isPull) setRefreshing(true);
      setError(null);

      try {
        const res = await fetchClassroomWorkspace(id);
        setData(res);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Nu am putut încărca detaliile clasei.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id]
  );

  useEffect(() => {
    void loadWorkspace(false);
  }, [loadWorkspace]);

  async function handleShareCode() {
    if (!data) return;
    try {
      await Share.share({
        message: `Înscrie-te în clasa "${data.classroom.name}" pe EduCode AI cu codul: ${data.classroom.invite_code}`,
      });
    } catch {
      // Dismissed
    }
  }

  function difficultyBadge(diff: string) {
    if (diff === 'hard') {
      return {
        label: 'Dificil',
        bg: colors.roseBg,
        border: colors.roseBorder,
        text: colors.roseText,
      };
    }
    if (diff === 'medium') {
      return {
        label: 'Mediu',
        bg: colors.amberBg,
        border: colors.amberBorder,
        text: colors.amberText,
      };
    }
    return {
      label: 'Ușor',
      bg: colors.emeraldBg,
      border: colors.emeraldBorder,
      text: colors.emeraldText,
    };
  }

  const classroom = data?.classroom;
  const students = classroom?.students ?? [];
  const problems = classroom?.problems ?? [];
  const assignments = data?.assignments ?? [];
  const materials = data?.materials ?? [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Top Bar */}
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
            {classroom?.name ?? 'Clasă'}
          </Text>
          {classroom && (
            <Pressable onPress={() => void handleShareCode()} style={styles.codeInline}>
              <Text style={[styles.topSub, { color: colors.muted }]}>
                Cod invitație: {classroom.invite_code}
              </Text>
              <Share2 size={11} color={colors.muted} />
            </Pressable>
          )}
        </View>

        <Pressable
          onPress={() => void loadWorkspace(true)}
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
            onPress={() => void loadWorkspace(true)}
            style={[styles.retryBtn, { backgroundColor: colors.primaryBg }]}
          >
            <Text style={[styles.retryBtnText, { color: colors.primaryText }]}>
              Reîncearcă
            </Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadWorkspace(true)}
              tintColor={colors.text}
            />
          }
        >
          {/* Prominent AI Analytics CTA */}
          <Pressable
            onPress={() =>
              router.push(`/teacher/classroom/${id}/analytics` as Href)
            }
            style={({ pressed }) => [
              styles.analyticsBanner,
              {
                backgroundColor: colors.indigoBg,
                borderColor: colors.indigoBorder,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <View style={[styles.analyticsIcon, { backgroundColor: colors.indigoSolid }]}>
              <BarChart3 size={20} color="#FFFFFF" />
            </View>
            <View style={styles.analyticsTextWrap}>
              <Text style={[styles.analyticsTitle, { color: colors.indigoText }]}>
                Dashboard Analitic AI
              </Text>
              <Text style={[styles.analyticsSub, { color: colors.muted }]}>
                Grafice lacune, distribuție erori, matrice elevi & rezumate AI
              </Text>
            </View>
            <ChevronRight size={18} color={colors.indigoSolid} />
          </Pressable>

          {/* Segmented Tabs */}
          <View
            style={[
              styles.tabsRow,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            {(
              [
                {
                  key: 'assignments',
                  label: `Teme (${assignments.length})`,
                },
                {
                  key: 'materials',
                  label: `Materiale (${materials.length})`,
                },
                {
                  key: 'students',
                  label: `Elevi (${students.length})`,
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setActiveTab(tab.key)}
                  style={[
                    styles.tabBtn,
                    active && {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabBtnText,
                      { color: active ? colors.text : colors.muted },
                    ]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* TAB 1: Teme & Probleme (Read-Only) */}
          {activeTab === 'assignments' && (
            <View style={styles.tabContent}>
              <Text style={[styles.sectionLabel, { color: colors.muted }]}>
                TEME ASIGNATE ({assignments.length})
              </Text>

              {assignments.length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.emptyText, { color: colors.muted }]}>
                    Nu există teme create în această clasă. Temele se pot crea din
                    platforma web.
                  </Text>
                </View>
              ) : (
                assignments.map((a) => {
                  const dueText = formatDueDateRo(a.due_date);
                  const completed = a.completed_students_count ?? 0;
                  const targetCount = a.target_students_count ?? students.length;
                  return (
                    <View
                      key={a.id}
                      style={[
                        styles.card,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.cardHeaderRow}>
                        <Text style={[styles.cardTitle, { color: colors.text }]}>
                          {a.title}
                        </Text>
                        {dueText && (
                          <View
                            style={[
                              styles.badge,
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
                                styles.badgeText,
                                {
                                  color: a.is_overdue ? colors.roseText : colors.muted,
                                },
                              ]}
                            >
                              {a.is_overdue ? 'Termen depășit' : dueText}
                            </Text>
                          </View>
                        )}
                      </View>

                      {a.description ? (
                        <Text style={[styles.cardDesc, { color: colors.muted }]}>
                          {a.description}
                        </Text>
                      ) : null}

                      <Text style={[styles.progressMeta, { color: colors.textSecondary }]}>
                        Progres: {completed}/{targetCount} elevi au finalizat •{' '}
                        {a.problems.length} probleme
                      </Text>

                      {a.problems.length > 0 && (
                        <View style={styles.subList}>
                          {a.problems.map((p) => {
                            const db = difficultyBadge(p.difficulty);
                            return (
                              <View
                                key={p.id}
                                style={[
                                  styles.subItem,
                                  {
                                    backgroundColor: colors.bg,
                                    borderColor: colors.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[styles.subItemTitle, { color: colors.text }]}
                                  numberOfLines={1}
                                >
                                  {p.name}
                                </Text>
                                <View
                                  style={[
                                    styles.diffPill,
                                    { backgroundColor: db.bg, borderColor: db.border },
                                  ]}
                                >
                                  <Text
                                    style={[styles.diffPillText, { color: db.text }]}
                                  >
                                    {db.label}
                                  </Text>
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  );
                })
              )}

              <Text style={[styles.sectionLabel, { color: colors.muted, marginTop: 8 }]}>
                PROBLEME CUSTOM ALE CLASEI ({problems.length})
              </Text>

              {problems.length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.emptyText, { color: colors.muted }]}>
                    Nu există probleme custom create în această clasă.
                  </Text>
                </View>
              ) : (
                problems.map((p) => {
                  const db = difficultyBadge(p.difficulty);
                  return (
                    <View
                      key={p.id}
                      style={[
                        styles.card,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.cardHeaderRow}>
                        <View style={styles.rowLeft}>
                          <BookOpen size={15} color={colors.muted} />
                          <Text
                            style={[styles.cardTitle, { color: colors.text }]}
                            numberOfLines={2}
                          >
                            {p.name}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.diffPill,
                            { backgroundColor: db.bg, borderColor: db.border },
                          ]}
                        >
                          <Text style={[styles.diffPillText, { color: db.text }]}>
                            {db.label}
                          </Text>
                        </View>
                      </View>

                      {p.concept_tags && p.concept_tags.length > 0 && (
                        <View style={styles.tagsWrap}>
                          {p.concept_tags.map((tag) => (
                            <WeaknessBadge
                              key={tag}
                              label={formatConceptLabel(tag)}
                              tone="neutral"
                            />
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </View>
          )}

          {/* TAB 2: Materiale de studiu (Read-Only) */}
          {activeTab === 'materials' && (
            <View style={styles.tabContent}>
              {materials.length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.emptyText, { color: colors.muted }]}>
                    Nu există materiale de studiu încărcate în această clasă. Poți
                    încărca fișiere PDF/Markdown de pe platforma web.
                  </Text>
                </View>
              ) : (
                materials.map((m) => (
                  <Pressable
                    key={m.id}
                    onPress={() => setSelectedMaterial(m)}
                    style={({ pressed }) => [
                      styles.card,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <View style={styles.cardHeaderRow}>
                      <View style={styles.rowLeft}>
                        <FileText size={17} color={colors.indigoSolid} />
                        <Text
                          style={[styles.cardTitle, { color: colors.text }]}
                          numberOfLines={2}
                        >
                          {m.title}
                        </Text>
                      </View>
                      <ChevronRight size={16} color={colors.muted} />
                    </View>
                    <Text style={[styles.cardDesc, { color: colors.muted }]} numberOfLines={2}>
                      {m.content_text}
                    </Text>
                    <Text style={[styles.metaSmall, { color: colors.muted }]}>
                      {m.chunks_count ?? 0} fragmente RAG indexate
                      {m.created_at ? ` • ${formatShortDateRo(m.created_at)}` : ''}
                    </Text>
                  </Pressable>
                ))
              )}
            </View>
          )}

          {/* TAB 3: Elevi -> Tap to open Student AI Report */}
          {activeTab === 'students' && (
            <View style={styles.tabContent}>
              {students.length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Users size={24} color={colors.muted} />
                  <Text style={[styles.emptyText, { color: colors.muted }]}>
                    Nu sunt încă elevi înscriși. Trimite codul de invitație{' '}
                    {classroom?.invite_code}.
                  </Text>
                </View>
              ) : (
                students.map((stu) => {
                  const fullName =
                    [stu.first_name, stu.last_name]
                      .filter(Boolean)
                      .join(' ')
                      .trim() ||
                    stu.email ||
                    'Elev';
                  return (
                    <Pressable
                      key={stu.id}
                      onPress={() =>
                        router.push(
                          `/teacher/classroom/${id}/student/${stu.id}` as Href
                        )
                      }
                      style={({ pressed }) => [
                        styles.studentRow,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.studentAvatar,
                          { backgroundColor: colors.surfaceAlt },
                        ]}
                      >
                        <Text
                          style={[styles.studentInitials, { color: colors.text }]}
                        >
                          {getInitials(stu.first_name, stu.last_name, stu.email)}
                        </Text>
                      </View>
                      <View style={styles.studentInfo}>
                        <Text
                          style={[styles.studentName, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {fullName}
                        </Text>
                        <Text
                          style={[styles.studentEmail, { color: colors.muted }]}
                          numberOfLines={1}
                        >
                          {stu.email}
                        </Text>
                      </View>
                      <View style={styles.studentRight}>
                        <Text
                          style={[styles.reportLink, { color: colors.indigoText }]}
                        >
                          Raport AI
                        </Text>
                        <ChevronRight size={15} color={colors.indigoSolid} />
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>
          )}
        </ScrollView>
      )}

      {/* Material Reader Modal */}
      <Modal
        visible={Boolean(selectedMaterial)}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedMaterial(null)}
      >
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
          <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
            <Text
              style={[styles.topTitle, { color: colors.text, flex: 1 }]}
              numberOfLines={2}
            >
              {selectedMaterial?.title}
            </Text>
            <Pressable
              onPress={() => setSelectedMaterial(null)}
              hitSlop={10}
              style={[
                styles.iconBtn,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <X size={18} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.materialBody}>
            <Text style={[styles.materialText, { color: colors.text }]}>
              {selectedMaterial?.content_text}
            </Text>
          </ScrollView>
        </SafeAreaView>
      </Modal>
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
  codeInline: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  topSub: { fontSize: 12, fontFamily: 'monospace' },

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
    paddingBottom: 36,
    gap: 16,
  },
  analyticsBanner: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  analyticsIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  analyticsTextWrap: { flex: 1, gap: 2 },
  analyticsTitle: { fontSize: 15.5, fontWeight: '800' },
  analyticsSub: { fontSize: 12, lineHeight: 17 },

  tabsRow: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
  },
  tabBtnText: { fontSize: 12.5, fontWeight: '700' },

  tabContent: { gap: 12 },
  sectionLabel: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.5 },
  emptyBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: { fontSize: 13.5, lineHeight: 20, textAlign: 'center' },

  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 15,
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  cardDesc: { fontSize: 13, lineHeight: 19 },
  progressMeta: { fontSize: 12.5, fontWeight: '600' },
  metaSmall: { fontSize: 11.5 },

  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: { fontSize: 11, fontWeight: '700' },

  subList: { gap: 6 },
  subItem: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  subItemTitle: { flex: 1, fontSize: 13, fontWeight: '600' },
  diffPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  diffPillText: { fontSize: 11, fontWeight: '700' },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },

  studentRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  studentAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentInitials: { fontSize: 14, fontWeight: '800' },
  studentInfo: { flex: 1, gap: 2 },
  studentName: { fontSize: 14.5, fontWeight: '700' },
  studentEmail: { fontSize: 12 },
  studentRight: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  reportLink: { fontSize: 12.5, fontWeight: '700' },

  materialBody: { padding: 20, paddingBottom: 40 },
  materialText: { fontSize: 14.5, lineHeight: 22 },
});

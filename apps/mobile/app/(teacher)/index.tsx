import { ScreenSkeleton } from '@/components/ScreenSkeleton';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { createTeacherClassroom, fetchTeacherClassrooms } from '@/lib/api';
import type { TeacherClassroomListItem } from '@/lib/types';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import {
  BarChart3,
  BookOpen,
  ChevronRight,
  GraduationCap,
  Plus,
  RefreshCw,
  Share2,
  Users,
  WifiOff,
  X,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function TeacherClassroomsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { profile, refreshProfile } = useAuth();

  const [classrooms, setClassrooms] = useState<TeacherClassroomListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create classroom modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadClassrooms = useCallback(async (isPull = false) => {
    if (isPull) setRefreshing(true);
    setError(null);

    try {
      const res = await fetchTeacherClassrooms();
      setClassrooms(res.classrooms);
      if (isPull) {
        void refreshProfile();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nu am putut încărca lista de clase.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshProfile]);

  useFocusEffect(
    useCallback(() => {
      void loadClassrooms(false);
    }, [loadClassrooms])
  );

  async function handleCreateClassroom() {
    const trimmed = newClassName.trim();
    if (trimmed.length < 2) {
      setCreateError('Numele clasei trebuie să aibă cel puțin 2 caractere.');
      return;
    }

    setCreating(true);
    setCreateError(null);

    try {
      const res = await createTeacherClassroom(trimmed);
      setClassrooms((prev) => [
        { ...res.classroom, students_count: 0, problems_count: 0 },
        ...prev,
      ]);
      setNewClassName('');
      setModalVisible(false);
      void refreshProfile();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Nu am putut crea clasa.'
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleShareInviteCode(classroom: TeacherClassroomListItem) {
    try {
      await Share.share({
        message: `Înscrie-te în clasa "${classroom.name}" pe EduCode AI folosind codul de invitație: ${classroom.invite_code}`,
      });
    } catch {
      // User dismissed share sheet
    }
  }

  const firstName = profile?.first_name?.trim() || 'Profesor';
  const totalStudents = classrooms.reduce(
    (sum, c) => sum + (c.students_count ?? 0),
    0
  );
  const totalProblems = classrooms.reduce(
    (sum, c) => sum + (c.problems_count ?? 0),
    0
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      {loading && classrooms.length === 0 ? (
        <ScreenSkeleton cards={4} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadClassrooms(true)}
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
                EduCode AI • Panou Profesor
              </Text>
            </View>
            <View
              style={[
                styles.roleBadge,
                { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder },
              ]}
            >
              <GraduationCap size={14} color={colors.indigoSolid} />
              <Text style={[styles.roleBadgeText, { color: colors.indigoText }]}>
                Profesor
              </Text>
            </View>
          </View>

          {/* Summary KPI Row */}
          <View style={styles.kpiRow}>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiVal, { color: colors.text }]}>
                {classrooms.length}
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.muted }]}>Clase</Text>
            </View>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiVal, { color: colors.text }]}>
                {totalStudents}
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.muted }]}>Elevi</Text>
            </View>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiVal, { color: colors.text }]}>
                {totalProblems}
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.muted }]}>Probleme</Text>
            </View>
          </View>

          {/* Create Classroom CTA */}
          <Pressable
            onPress={() => {
              setCreateError(null);
              setModalVisible(true);
            }}
            style={({ pressed }) => [
              styles.createBtn,
              { backgroundColor: colors.primaryBg, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Plus size={18} color={colors.primaryText} />
            <Text style={[styles.createBtnText, { color: colors.primaryText }]}>
              Creează o clasă nouă
            </Text>
          </Pressable>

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
                onPress={() => void loadClassrooms(true)}
                hitSlop={8}
                style={[styles.retryChip, { borderColor: colors.roseBorder }]}
              >
                <RefreshCw size={13} color={colors.roseText} />
              </Pressable>
            </View>
          )}

          {/* Classrooms List */}
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Clasele tale ({classrooms.length})
            </Text>
          </View>

          {classrooms.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <GraduationCap size={32} color={colors.muted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                Nu ai creat încă nicio clasă
              </Text>
              <Text style={[styles.emptySub, { color: colors.muted }]}>
                Creează prima clasă și trimite codul de invitație elevilor tăi pentru
                a urmări analizele AI și progresul lor direct de pe telefon.
              </Text>
            </View>
          ) : (
            <View style={styles.list}>
              {classrooms.map((c) => (
                <View
                  key={c.id}
                  style={[
                    styles.classCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      router.push(`/teacher/classroom/${c.id}` as Href)
                    }
                    style={({ pressed }) => [
                      styles.classCardHeader,
                      { opacity: pressed ? 0.75 : 1 },
                    ]}
                  >
                    <View style={styles.classTitleWrap}>
                      <Text
                        style={[styles.className, { color: colors.text }]}
                        numberOfLines={2}
                      >
                        {c.name}
                      </Text>

                      <View style={styles.classMetaRow}>
                        <View style={styles.metaItem}>
                          <Users size={13} color={colors.muted} />
                          <Text style={[styles.metaText, { color: colors.muted }]}>
                            {c.students_count ?? 0}{' '}
                            {(c.students_count ?? 0) === 1 ? 'elev' : 'elevi'}
                          </Text>
                        </View>
                        <View style={styles.metaItem}>
                          <BookOpen size={13} color={colors.muted} />
                          <Text style={[styles.metaText, { color: colors.muted }]}>
                            {c.problems_count ?? 0} probleme
                          </Text>
                        </View>
                      </View>
                    </View>
                    <ChevronRight size={18} color={colors.muted} />
                  </Pressable>

                  {/* Invite Code + Quick Analytics Row */}
                  <View
                    style={[
                      styles.classFooter,
                      { borderTopColor: colors.border },
                    ]}
                  >
                    <Pressable
                      onPress={() => void handleShareInviteCode(c)}
                      style={({ pressed }) => [
                        styles.codeChip,
                        {
                          backgroundColor: colors.surfaceAlt,
                          borderColor: colors.border,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.codeText, { color: colors.text }]}>
                        Cod: {c.invite_code}
                      </Text>
                      <Share2 size={13} color={colors.muted} />
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        router.push(`/teacher/classroom/${c.id}/analytics` as Href)
                      }
                      style={({ pressed }) => [
                        styles.analyticsChip,
                        {
                          backgroundColor: colors.indigoBg,
                          borderColor: colors.indigoBorder,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <BarChart3 size={14} color={colors.indigoSolid} />
                      <Text
                        style={[
                          styles.analyticsChipText,
                          { color: colors.indigoText },
                        ]}
                      >
                        Analiză AI
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {/* Create Classroom Modal */}
      <Modal
        visible={modalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => {
          if (!creating) setModalVisible(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Creează clasă nouă
              </Text>
              <Pressable
                onPress={() => !creating && setModalVisible(false)}
                hitSlop={10}
              >
                <X size={20} color={colors.muted} />
              </Pressable>
            </View>

            <Text style={[styles.modalDesc, { color: colors.muted }]}>
              Codul unic de invitație pentru elevi va fi generat automat.
            </Text>

            <TextInput
              value={newClassName}
              onChangeText={(val) => {
                setNewClassName(val);
                setCreateError(null);
              }}
              placeholder="Ex: Algoritmică — Clasa a X-a B"
              placeholderTextColor={colors.muted}
              maxLength={100}
              editable={!creating}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => void handleCreateClassroom()}
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.bg,
                  borderColor: colors.borderStrong,
                  color: colors.text,
                },
              ]}
            />

            {createError && (
              <Text style={[styles.modalError, { color: colors.roseText }]}>
                {createError}
              </Text>
            )}

            <View style={styles.modalActions}>
              <Pressable
                disabled={creating}
                onPress={() => setModalVisible(false)}
                style={[styles.modalCancelBtn, { borderColor: colors.border }]}
              >
                <Text style={[styles.modalCancelText, { color: colors.muted }]}>
                  Anulează
                </Text>
              </Pressable>
              <Pressable
                disabled={creating}
                onPress={() => void handleCreateClassroom()}
                style={[
                  styles.modalSubmitBtn,
                  {
                    backgroundColor: colors.primaryBg,
                    opacity: creating ? 0.6 : 1,
                  },
                ]}
              >
                {creating ? (
                  <ActivityIndicator size="small" color={colors.primaryText} />
                ) : (
                  <Text
                    style={[
                      styles.modalSubmitText,
                      { color: colors.primaryText },
                    ]}
                  >
                    Creează clasa
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    padding: 20,
    paddingBottom: 36,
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
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  roleBadgeText: { fontSize: 12, fontWeight: '700' },

  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 2,
  },
  kpiVal: { fontSize: 22, fontWeight: '900' },
  kpiLbl: { fontSize: 11.5, fontWeight: '600' },

  createBtn: {
    minHeight: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  createBtnText: { fontSize: 15, fontWeight: '700' },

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

  sectionHeaderRow: { marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },

  emptyCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptySub: { fontSize: 13.5, lineHeight: 20, textAlign: 'center' },

  list: { gap: 12 },
  classCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  classCardHeader: {
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  classTitleWrap: { flex: 1, gap: 8 },
  className: { fontSize: 16.5, fontWeight: '800', lineHeight: 22 },
  classMetaRow: { flexDirection: 'row', gap: 14 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { fontSize: 12.5, fontWeight: '600' },

  classFooter: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  codeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  codeText: { fontSize: 12, fontWeight: '700', fontFamily: 'monospace' },
  analyticsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  analyticsChipText: { fontSize: 12.5, fontWeight: '700' },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  modalDesc: { fontSize: 13, lineHeight: 19 },
  modalInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  modalError: { fontSize: 12.5, fontWeight: '600' },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { fontSize: 14, fontWeight: '700' },
  modalSubmitBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitText: { fontSize: 14, fontWeight: '700' },
});

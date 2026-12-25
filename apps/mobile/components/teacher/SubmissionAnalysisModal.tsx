import { CodeSnippetCard } from '@/components/CodeSnippetCard';
import { WeaknessBadge } from '@/components/WeaknessBadge';
import { useTheme } from '@/context/ThemeContext';
import { fetchSubmissionAnalysis } from '@/lib/api';
import { formatConceptLabel } from '@/lib/formatters';
import type { CodingLanguage, SubmissionAnalysisPayload } from '@/lib/types';
import {
  Bot,
  Clock,
  Code2,
  Lightbulb,
  MessageSquare,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface SubmissionAnalysisModalProps {
  submissionId: string | null;
  onClose: () => void;
}

const ERROR_PATTERN_LABELS: Record<string, string> = {
  syntax: 'Erori de sintaxă',
  logic_edge_cases: 'Logică & cazuri limită',
  complexity: 'Complexitate / TLE',
  io_format: 'Format I/O',
  runtime_memory: 'Runtime / Memorie',
  none: 'Fără tipar critic',
};

function formatDurationSec(seconds: unknown): string {
  const num = typeof seconds === 'number' ? seconds : Number(seconds);
  if (!Number.isFinite(num) || num < 0) return '—';
  const mins = Math.floor(num / 60);
  const secs = Math.round(num % 60);
  return mins === 0 ? `${secs}s` : `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function SubmissionAnalysisModal({
  submissionId,
  onClose,
}: SubmissionAnalysisModalProps) {
  const { colors } = useTheme();
  const [data, setData] = useState<SubmissionAnalysisPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!submissionId) {
      setData(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchSubmissionAnalysis(submissionId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Nu am putut încărca analiza submisiei.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [submissionId]);

  const studentName = data?.student
    ? [data.student.first_name, data.student.last_name]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      data.student.email ||
      'Elev'
    : 'Elev';

  const telemetry = data?.submission.telemetry ?? {};
  const codingLang: CodingLanguage =
    data?.submission.coding_language === 'python' ? 'python' : 'cpp';

  const independenceMeta = (() => {
    const lvl = data?.analysis?.independence_level;
    if (lvl === 'high') {
      return {
        label: 'Independență ridicată',
        bg: colors.emeraldBg,
        border: colors.emeraldBorder,
        text: colors.emeraldText,
      };
    }
    if (lvl === 'medium') {
      return {
        label: 'Independență medie',
        bg: colors.amberBg,
        border: colors.amberBorder,
        text: colors.amberText,
      };
    }
    if (lvl === 'low') {
      return {
        label: 'Independență scăzută',
        bg: colors.roseBg,
        border: colors.roseBorder,
        text: colors.roseText,
      };
    }
    return null;
  })();

  return (
    <Modal
      visible={Boolean(submissionId)}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <View style={styles.headerText}>
            <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
              {data ? data.problem.name : 'Analiză submisie AI'}
            </Text>
            {data && (
              <Text style={[styles.headerSub, { color: colors.muted }]} numberOfLines={1}>
                {studentName} • Scor {data.submission.score} • {data.submission.status}
              </Text>
            )}
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={[
              styles.closeBtn,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            <X size={18} color={colors.text} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.indigoSolid} />
            <Text style={[styles.centerText, { color: colors.muted }]}>
              Se încarcă analiza AI și telemetria...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.center}>
            <XCircle size={30} color={colors.roseSolid} />
            <Text style={[styles.centerText, { color: colors.roseText }]}>{error}</Text>
          </View>
        ) : data ? (
          <ScrollView contentContainerStyle={styles.content}>
            {/* AI Pedagogical Summary */}
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.sectionHeader}>
                <Sparkles size={17} color={colors.indigoSolid} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Rezumat Agent AI
                </Text>
              </View>

              {data.analysis && data.analysis.status === 'completed' ? (
                <>
                  <View style={styles.pillsWrap}>
                    {independenceMeta && (
                      <View
                        style={[
                          styles.pill,
                          {
                            backgroundColor: independenceMeta.bg,
                            borderColor: independenceMeta.border,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.pillText, { color: independenceMeta.text }]}
                        >
                          {independenceMeta.label}
                        </Text>
                      </View>
                    )}

                    {data.analysis.self_correction_observed && (
                      <View
                        style={[
                          styles.pill,
                          {
                            backgroundColor: colors.emeraldBg,
                            borderColor: colors.emeraldBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.pillText, { color: colors.emeraldText }]}
                        >
                          Auto-corectare observată
                        </Text>
                      </View>
                    )}

                    {data.analysis.error_pattern && (
                      <View
                        style={[
                          styles.pill,
                          {
                            backgroundColor: colors.surfaceAlt,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.pillText, { color: colors.muted }]}>
                          {ERROR_PATTERN_LABELS[data.analysis.error_pattern] ??
                            data.analysis.error_pattern}
                        </Text>
                      </View>
                    )}
                  </View>

                  {data.analysis.teacher_summary && (
                    <Text style={[styles.summaryBody, { color: colors.text }]}>
                      {data.analysis.teacher_summary}
                    </Text>
                  )}

                  {data.analysis.recommended_focus && (
                    <View
                      style={[
                        styles.focusBox,
                        {
                          backgroundColor: colors.indigoBg,
                          borderColor: colors.indigoBorder,
                        },
                      ]}
                    >
                      <Lightbulb size={15} color={colors.indigoSolid} />
                      <Text style={[styles.focusText, { color: colors.indigoText }]}>
                        {data.analysis.recommended_focus}
                      </Text>
                    </View>
                  )}

                  {data.analysis.weaknesses.length > 0 && (
                    <View style={styles.pillsWrap}>
                      {data.analysis.weaknesses.map((w) => (
                        <WeaknessBadge
                          key={w}
                          label={formatConceptLabel(w)}
                          tone="amber"
                        />
                      ))}
                    </View>
                  )}
                </>
              ) : (
                <Text style={[styles.mutedBody, { color: colors.muted }]}>
                  {data.analysis?.status === 'pending'
                    ? 'Analiza AI este în curs de procesare în coada asincronă.'
                    : 'Nu există încă o analiză AI finalizată pentru această submisie.'}
                </Text>
              )}
            </View>

            {/* Telemetry Snapshot */}
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.sectionHeader}>
                <Clock size={17} color={colors.amberSolid} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Telemetrie sesiune
                </Text>
              </View>

              <View style={styles.telemetryGrid}>
                <View style={[styles.telBox, { backgroundColor: colors.bg }]}>
                  <Text style={[styles.telVal, { color: colors.text }]}>
                    {formatDurationSec(telemetry.session_duration_sec)}
                  </Text>
                  <Text style={[styles.telLbl, { color: colors.muted }]}>
                    Durată totală
                  </Text>
                </View>
                <View style={[styles.telBox, { backgroundColor: colors.bg }]}>
                  <Text style={[styles.telVal, { color: colors.text }]}>
                    {formatDurationSec(telemetry.max_pause_sec)}
                  </Text>
                  <Text style={[styles.telLbl, { color: colors.muted }]}>
                    Pauză maximă
                  </Text>
                </View>
                <View style={[styles.telBox, { backgroundColor: colors.bg }]}>
                  <Text style={[styles.telVal, { color: colors.text }]}>
                    {Number(telemetry.submit_attempts ?? 1)} /{' '}
                    {Number(telemetry.run_attempts ?? 0)}
                  </Text>
                  <Text style={[styles.telLbl, { color: colors.muted }]}>
                    Submit / Run
                  </Text>
                </View>
                <View style={[styles.telBox, { backgroundColor: colors.bg }]}>
                  <Text style={[styles.telVal, { color: colors.text }]}>
                    {data.tutor_session?.hints_given_count ??
                      Number(telemetry.tutor_messages_count ?? 0)}
                  </Text>
                  <Text style={[styles.telLbl, { color: colors.muted }]}>
                    Indicii Tutor AI
                  </Text>
                </View>
              </View>
            </View>

            {/* Source Code */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeader}>
                <Code2 size={17} color={colors.text} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Cod sursă trimis
                </Text>
              </View>
              <CodeSnippetCard
                code={data.submission.source_code}
                language={codingLang}
              />
            </View>

            {/* Tutor Conversation (if any) */}
            {data.tutor_messages.length > 0 && (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.sectionHeader}>
                  <MessageSquare size={17} color={colors.indigoSolid} />
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Conversație Tutor AI ({data.tutor_messages.length})
                  </Text>
                </View>

                <View style={styles.chatList}>
                  {data.tutor_messages.map((msg) => {
                    const isTutor = msg.sender === 'tutor';
                    return (
                      <View
                        key={msg.id}
                        style={[
                          styles.chatBubble,
                          isTutor
                            ? {
                                backgroundColor: colors.indigoBg,
                                borderColor: colors.indigoBorder,
                              }
                            : {
                                backgroundColor: colors.bg,
                                borderColor: colors.border,
                              },
                        ]}
                      >
                        <View style={styles.chatMetaRow}>
                          {isTutor && <Bot size={13} color={colors.indigoSolid} />}
                          <Text
                            style={[
                              styles.chatSender,
                              {
                                color: isTutor
                                  ? colors.indigoText
                                  : colors.muted,
                              },
                            ]}
                          >
                            {isTutor
                              ? `Tutor AI${msg.hint_level ? ` • Nivel ${msg.hint_level}` : ''}`
                              : studentName}
                          </Text>
                        </View>
                        <Text style={[styles.chatText, { color: colors.text }]}>
                          {msg.content}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}
          </ScrollView>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  headerText: { flex: 1 },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  headerSub: { fontSize: 12.5, marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  centerText: { fontSize: 14, textAlign: 'center' },
  content: {
    padding: 18,
    paddingBottom: 36,
    gap: 16,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  sectionBlock: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  pillsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: { fontSize: 11.5, fontWeight: '700' },
  summaryBody: { fontSize: 14, lineHeight: 21 },
  mutedBody: { fontSize: 13.5, lineHeight: 20 },
  focusBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  focusText: { flex: 1, fontSize: 13, lineHeight: 19, fontWeight: '600' },

  telemetryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  telBox: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 12,
    padding: 12,
    gap: 3,
  },
  telVal: { fontSize: 16, fontWeight: '800' },
  telLbl: { fontSize: 11.5, fontWeight: '600' },

  chatList: { gap: 10 },
  chatBubble: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  chatMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chatSender: { fontSize: 11.5, fontWeight: '700' },
  chatText: { fontSize: 13.5, lineHeight: 19 },
});

import { CodeSnippetCard } from '@/components/CodeSnippetCard';
import {
  QuizOptionButton,
  type QuizOptionVisualState,
} from '@/components/QuizOptionButton';
import { useAuth } from '@/context/AuthContext';
import { useDashboard } from '@/context/DashboardContext';
import { useTheme } from '@/context/ThemeContext';
import {
  ApiError,
  fetchDailyQuiz,
  fetchQuizReview,
  submitQuizAnswer,
} from '@/lib/api';
import {
  formatConceptLabel,
  formatQuestionTypeLabel,
  formatQuizSourceLabel,
} from '@/lib/formatters';
import type {
  GamificationAward,
  QuizQuestionItem,
  QuizSummary,
} from '@/lib/types';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Flame,
  Lightbulb,
  RefreshCw,
  Sparkles,
  X,
  XCircle,
  Zap,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function QuizScreen() {
  const router = useRouter();
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  const { colors } = useTheme();
  const { profile, refreshProfile } = useAuth();
  const { syncQuizState, refreshSummary, refreshHistory } = useDashboard();

  const isInitialReview = mode === 'review' && id !== 'daily';

  const [quiz, setQuiz] = useState<QuizSummary | null>(null);
  const [questions, setQuestions] = useState<QuizQuestionItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [reviewMode, setReviewMode] = useState(isInitialReview);
  const [showSummary, setShowSummary] = useState(false);
  const [gamification, setGamification] = useState<GamificationAward | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadQuiz = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const data =
        id === 'daily' || !id
          ? await fetchDailyQuiz()
          : await fetchQuizReview(id);

      setQuiz(data.quiz);
      setQuestions(data.questions);
      // Immediately notify Home/Progress that today's quiz exists / is loaded
      syncQuizState(data.quiz);

      if (isInitialReview) {
        setReviewMode(true);
        setShowSummary(false);
        setCurrentIndex(0);
      } else if (data.quiz.status === 'completed') {
        setReviewMode(true);
        setShowSummary(true);
        setCurrentIndex(0);
      } else {
        // Resume directly on the first unanswered question
        const firstUnansweredIdx = data.questions.findIndex((q) => !q.is_answered);
        setCurrentIndex(firstUnansweredIdx >= 0 ? firstUnansweredIdx : 0);
        setReviewMode(false);
        setShowSummary(false);
      }
      setSelectedOption(null);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Nu am putut încărca quiz-ul. Încearcă din nou.'
      );
    } finally {
      setLoading(false);
    }
  }, [id, isInitialReview, syncQuizState]);

  useEffect(() => {
    void loadQuiz();
  }, [loadQuiz]);

  const currentQuestion = questions[currentIndex] ?? null;

  async function triggerHaptic(type: 'success' | 'warning' | 'select') {
    if (Platform.OS === 'web') return;
    try {
      if (type === 'select') {
        await Haptics.selectionAsync();
      } else if (type === 'success') {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
    } catch {
      // Ignore haptics errors on unsupported emulators
    }
  }

  function handleSelectOption(optionIdx: number) {
    if (!currentQuestion || currentQuestion.is_answered || submitting) return;
    setSelectedOption(optionIdx);
    setSubmitError(null);
    void triggerHaptic('select');
  }

  async function handleVerifyAnswer() {
    if (
      !quiz ||
      !currentQuestion ||
      selectedOption === null ||
      currentQuestion.is_answered ||
      submitting
    ) {
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await submitQuizAnswer(quiz.id, currentQuestion.id, selectedOption);

      void triggerHaptic(res.is_correct ? 'success' : 'warning');

      setQuestions((prev) =>
        prev.map((q) => (q.id === res.question.id ? res.question : q))
      );

      const updatedQuiz: QuizSummary = {
        ...quiz,
        score: res.score,
        answered_count: res.answered_count,
        status: res.quiz_completed ? 'completed' : 'in_progress',
        xp_awarded: res.gamification?.xp_awarded ?? quiz.xp_awarded,
        completed_at: res.quiz_completed
          ? new Date().toISOString()
          : quiz.completed_at,
      };

      setQuiz(updatedQuiz);
      // Push updated progress straight to Home & Progress (0ms lag on back navigation)
      syncQuizState(updatedQuiz, res.gamification);

      if (res.gamification) {
        setGamification(res.gamification);
        void refreshProfile();
        void refreshSummary({ silent: true });
        void refreshHistory({ silent: true });
      }
    } catch (err) {
      // If 409 Conflict (already answered on another device), sync question from response
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        err.data &&
        typeof err.data === 'object' &&
        'question' in err.data
      ) {
        const synced = (err.data as { question: QuizQuestionItem }).question;
        setQuestions((prev) =>
          prev.map((q) => (q.id === synced.id ? synced : q))
        );
        return;
      }

      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Nu am putut salva răspunsul. Încearcă din nou.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleNext() {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1);
      setSelectedOption(null);
      setSubmitError(null);
      return;
    }

    if (reviewMode) {
      router.back();
    } else {
      setShowSummary(true);
    }
  }

  function handlePrev() {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
      setSelectedOption(null);
      setSubmitError(null);
    }
  }

  function getOptionState(
    question: QuizQuestionItem,
    optionIdx: number
  ): QuizOptionVisualState {
    if (question.is_answered) {
      if (optionIdx === question.correct_index) {
        return 'correct';
      }
      if (optionIdx === question.student_answer_index) {
        return 'wrong';
      }
      return 'dimmed';
    }

    return selectedOption === optionIdx ? 'selected' : 'idle';
  }

  // ---------------------------------------------------------------------------
  // Loading / AI Generation State
  // ---------------------------------------------------------------------------
  if (loading) {
    return (
      <SafeAreaView style={[styles.centerSafe, { backgroundColor: colors.bg }]}>
        <View
          style={[
            styles.loadingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.loadingIconWrap, { backgroundColor: colors.indigoBg }]}>
            <Sparkles size={26} color={colors.indigoSolid} />
          </View>
          <Text style={[styles.loadingTitle, { color: colors.text }]}>
            {isInitialReview
              ? 'Se încarcă quiz-ul...'
              : 'Pregătim Quiz-ul Zilei'}
          </Text>
          <Text style={[styles.loadingDesc, { color: colors.muted }]}>
            {isInitialReview
              ? 'Încărcăm întrebările și explicațiile pedagogice.'
              : 'Agentul AI selectează 5 întrebări personalizate pe baza activității tale de pe platforma web...'}
          </Text>
          <ActivityIndicator
            size="large"
            color={colors.indigoSolid}
            style={{ marginTop: 8 }}
          />
        </View>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------------------
  // Error State
  // ---------------------------------------------------------------------------
  if (loadError || !quiz || questions.length === 0) {
    return (
      <SafeAreaView style={[styles.centerSafe, { backgroundColor: colors.bg }]}>
        <View
          style={[
            styles.loadingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <XCircle size={32} color={colors.roseSolid} />
          <Text style={[styles.loadingTitle, { color: colors.text }]}>
            Nu am putut încărca quiz-ul
          </Text>
          <Text style={[styles.loadingDesc, { color: colors.muted }]}>
            {loadError ?? 'Nu există întrebări disponibile momentan.'}
          </Text>
          <Pressable
            onPress={() => void loadQuiz()}
            style={({ pressed }) => [
              styles.primaryBtnFull,
              { backgroundColor: colors.primaryBg, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <RefreshCw size={16} color={colors.primaryText} />
            <Text style={[styles.primaryBtnText, { color: colors.primaryText }]}>
              Reîncearcă
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.back()}
            style={[styles.ghostBtn, { borderColor: colors.border }]}
          >
            <Text style={[styles.ghostBtnText, { color: colors.muted }]}>
              Înapoi la Acasă
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------------------
  // Final Summary Celebration Screen
  // ---------------------------------------------------------------------------
  if (showSummary) {
    const pct = Math.round(
      (quiz.score / Math.max(1, quiz.total_questions)) * 100
    );
    const earnedXp = gamification?.xp_awarded ?? quiz.xp_awarded;
    const currentStreak =
      gamification?.current_streak ?? profile?.current_streak ?? 1;

    const headline =
      pct === 100
        ? 'Scor perfect!'
        : pct >= 80
          ? 'Rezultat excelent!'
          : pct >= 60
            ? 'Progres solid!'
            : 'Bun antrenament!';

    const subtitle =
      pct >= 80
        ? 'Ai demonstrat o înțelegere foarte bună a conceptelor vizate azi.'
        : 'Revizuiește explicațiile de la întrebările greșite — te vor ajuta la următoarele probleme pe web.';

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <ScrollView contentContainerStyle={styles.summaryContent}>
          <View
            style={[
              styles.summaryHero,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.awardRing,
                {
                  backgroundColor:
                    pct >= 60 ? colors.emeraldBg : colors.amberBg,
                  borderColor:
                    pct >= 60 ? colors.emeraldBorder : colors.amberBorder,
                },
              ]}
            >
              <Award
                size={34}
                color={pct >= 60 ? colors.emeraldSolid : colors.amberSolid}
              />
            </View>

            <Text style={[styles.summaryTitle, { color: colors.text }]}>
              {headline}
            </Text>
            <Text style={[styles.summaryBigScore, { color: colors.text }]}>
              {quiz.score} / {quiz.total_questions}
            </Text>
            <Text style={[styles.summarySub, { color: colors.muted }]}>
              {subtitle}
            </Text>

            <View style={styles.summaryStatsRow}>
              <View
                style={[
                  styles.summaryStatBox,
                  {
                    backgroundColor: colors.indigoBg,
                    borderColor: colors.indigoBorder,
                  },
                ]}
              >
                <Zap size={18} color={colors.indigoSolid} />
                <Text style={[styles.summaryStatVal, { color: colors.indigoText }]}>
                  +{earnedXp} XP
                </Text>
                <Text style={[styles.summaryStatLabel, { color: colors.muted }]}>
                  Câștigați azi
                </Text>
              </View>

              <View
                style={[
                  styles.summaryStatBox,
                  {
                    backgroundColor: colors.amberBg,
                    borderColor: colors.amberBorder,
                  },
                ]}
              >
                <Flame size={18} color={colors.amberSolid} />
                <Text style={[styles.summaryStatVal, { color: colors.amberText }]}>
                  {currentStreak} {currentStreak === 1 ? 'zi' : 'zile'}
                </Text>
                <Text style={[styles.summaryStatLabel, { color: colors.muted }]}>
                  Streak curent
                </Text>
              </View>
            </View>
          </View>

          {/* Concept Breakdown */}
          <View
            style={[
              styles.breakdownCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.breakdownTitle, { color: colors.text }]}>
              Rezumat pe întrebări
            </Text>
            {questions.map((q, idx) => (
              <Pressable
                key={q.id}
                onPress={() => {
                  setReviewMode(true);
                  setShowSummary(false);
                  setCurrentIndex(idx);
                }}
                style={[
                  styles.breakdownRow,
                  { borderTopColor: colors.border, borderTopWidth: idx > 0 ? 1 : 0 },
                ]}
              >
                {q.is_correct ? (
                  <CheckCircle2 size={18} color={colors.emeraldSolid} />
                ) : (
                  <XCircle size={18} color={colors.roseSolid} />
                )}
                <View style={styles.breakdownTextCol}>
                  <Text style={[styles.breakdownConcept, { color: colors.text }]}>
                    {idx + 1}. {formatConceptLabel(q.concept_tag)}
                  </Text>
                  <Text
                    style={[styles.breakdownType, { color: colors.muted }]}
                    numberOfLines={1}
                  >
                    {formatQuestionTypeLabel(q.question_type)}
                  </Text>
                </View>
                <ArrowRight size={15} color={colors.muted} />
              </Pressable>
            ))}
          </View>

          <View style={styles.summaryActions}>
            <Pressable
              onPress={() => {
                setReviewMode(true);
                setShowSummary(false);
                setCurrentIndex(0);
              }}
              style={({ pressed }) => [
                styles.ghostBtn,
                {
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.surface,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.ghostBtnText, { color: colors.text }]}>
                Revizuiește toate întrebările
              </Text>
            </Pressable>

            <Pressable
              onPress={() => router.back()}
              style={({ pressed }) => [
                styles.primaryBtnFull,
                { backgroundColor: colors.primaryBg, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: colors.primaryText }]}>
                Înapoi la Acasă
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------------------
  // Active Question / Review Screen
  // ---------------------------------------------------------------------------
  if (!currentQuestion) return null;

  const isAnswered = currentQuestion.is_answered;
  const isLast = currentIndex === questions.length - 1;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Top Bar */}
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          style={[
            styles.closeBtn,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
          accessibilityLabel="Închide quiz"
        >
          <X size={18} color={colors.text} />
        </Pressable>

        <View style={styles.topCenter}>
          <Text style={[styles.topTitle, { color: colors.text }]}>
            {reviewMode ? 'Revizuire Quiz' : 'Quiz-ul Zilei'} • {currentIndex + 1}/
            {questions.length}
          </Text>
          <Text style={[styles.topSubtitle, { color: colors.muted }]} numberOfLines={1}>
            {formatQuizSourceLabel(quiz.source_type)}
          </Text>
        </View>

        <View
          style={[
            styles.scoreMiniBadge,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.scoreMiniText, { color: colors.text }]}>
            {quiz.score}/{questions.length}
          </Text>
        </View>
      </View>

      {/* 5-Segment Progress Bar */}
      <View style={styles.segmentsRow}>
        {questions.map((q, idx) => {
          let bg = colors.surfaceAlt;
          if (q.is_answered) {
            bg = q.is_correct ? colors.emeraldSolid : colors.roseSolid;
          } else if (idx === currentIndex) {
            bg = colors.indigoSolid;
          }
          return (
            <View
              key={q.id}
              style={[
                styles.segment,
                {
                  backgroundColor: bg,
                  opacity: idx === currentIndex ? 1 : q.is_answered ? 0.9 : 0.45,
                },
              ]}
            />
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={styles.questionScroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Question Metadata Badges */}
        <View style={styles.metaBadgesRow}>
          <View
            style={[
              styles.metaBadge,
              { backgroundColor: colors.indigoBg, borderColor: colors.indigoBorder },
            ]}
          >
            <Text style={[styles.metaBadgeText, { color: colors.indigoText }]}>
              {formatQuestionTypeLabel(currentQuestion.question_type)}
            </Text>
          </View>

          <View
            style={[
              styles.metaBadge,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.metaBadgeText, { color: colors.textSecondary }]}>
              {formatConceptLabel(currentQuestion.concept_tag)}
            </Text>
          </View>
        </View>

        {/* Question Prompt */}
        <Text style={[styles.questionText, { color: colors.text }]}>
          {currentQuestion.question_text}
        </Text>

        {/* Optional Code Block */}
        {currentQuestion.code_snippet && (
          <CodeSnippetCard
            code={currentQuestion.code_snippet}
            language={quiz.coding_language}
          />
        )}

        {/* 4 Answer Options */}
        <View style={styles.optionsList}>
          {currentQuestion.options.map((optText, idx) => (
            <QuizOptionButton
              key={idx}
              index={idx}
              text={optText}
              state={getOptionState(currentQuestion, idx)}
              disabled={isAnswered || submitting}
              onPress={() => handleSelectOption(idx)}
            />
          ))}
        </View>

        {submitError && (
          <View
            style={[
              styles.inlineError,
              { backgroundColor: colors.roseBg, borderColor: colors.roseBorder },
            ]}
          >
            <Text style={[styles.inlineErrorText, { color: colors.roseText }]}>
              {submitError}
            </Text>
          </View>
        )}

        {/* Instant Explanation Card */}
        {isAnswered && currentQuestion.explanation && (
          <View
            style={[
              styles.explanationCard,
              currentQuestion.is_correct
                ? {
                    backgroundColor: colors.emeraldBg,
                    borderColor: colors.emeraldBorder,
                  }
                : {
                    backgroundColor: colors.roseBg,
                    borderColor: colors.roseBorder,
                  },
            ]}
          >
            <View style={styles.explanationHeader}>
              <Lightbulb
                size={18}
                color={
                  currentQuestion.is_correct
                    ? colors.emeraldSolid
                    : colors.roseSolid
                }
              />
              <Text
                style={[
                  styles.explanationTitle,
                  {
                    color: currentQuestion.is_correct
                      ? colors.emeraldText
                      : colors.roseText,
                  },
                ]}
              >
                {currentQuestion.is_correct
                  ? 'Răspuns corect!'
                  : 'Nu chiar — iată explicația:'}
              </Text>
            </View>
            <Text style={[styles.explanationBody, { color: colors.text }]}>
              {currentQuestion.explanation}
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Bottom Sticky Action Footer */}
      <View
        style={[
          styles.footer,
          { backgroundColor: colors.surface, borderTopColor: colors.border },
        ]}
      >
        {reviewMode ? (
          <View style={styles.reviewFooterRow}>
            <Pressable
              onPress={handlePrev}
              disabled={currentIndex === 0}
              style={[
                styles.navHalfBtn,
                {
                  borderColor: colors.borderStrong,
                  opacity: currentIndex === 0 ? 0.4 : 1,
                },
              ]}
            >
              <ArrowLeft size={16} color={colors.text} />
              <Text style={[styles.navHalfText, { color: colors.text }]}>
                Înapoi
              </Text>
            </Pressable>

            <Pressable
              onPress={handleNext}
              style={[
                styles.navHalfBtnPrimary,
                { backgroundColor: colors.primaryBg },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: colors.primaryText }]}>
                {isLast ? 'Închide' : 'Următoarea'}
              </Text>
              {!isLast && <ArrowRight size={16} color={colors.primaryText} />}
            </Pressable>
          </View>
        ) : !isAnswered ? (
          <Pressable
            onPress={() => void handleVerifyAnswer()}
            disabled={selectedOption === null || submitting}
            style={({ pressed }) => [
              styles.primaryBtnFull,
              {
                backgroundColor: colors.primaryBg,
                opacity:
                  selectedOption === null || submitting
                    ? 0.45
                    : pressed
                      ? 0.85
                      : 1,
              },
            ]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={colors.primaryText} />
            ) : (
              <Text style={[styles.primaryBtnText, { color: colors.primaryText }]}>
                Verifică răspunsul
              </Text>
            )}
          </Pressable>
        ) : (
          <Pressable
            onPress={handleNext}
            style={({ pressed }) => [
              styles.primaryBtnFull,
              { backgroundColor: colors.primaryBg, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.primaryText }]}>
              {isLast ? 'Vezi rezultatul final' : 'Întrebarea următoare'}
            </Text>
            <ArrowRight size={16} color={colors.primaryText} />
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  centerSafe: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  loadingIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingTitle: { fontSize: 19, fontWeight: '800', textAlign: 'center' },
  loadingDesc: { fontSize: 13.5, lineHeight: 20, textAlign: 'center' },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCenter: { flex: 1, alignItems: 'center' },
  topTitle: { fontSize: 15, fontWeight: '800' },
  topSubtitle: { fontSize: 11.5, marginTop: 1 },
  scoreMiniBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  scoreMiniText: { fontSize: 12.5, fontWeight: '800' },

  segmentsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  segment: {
    flex: 1,
    height: 6,
    borderRadius: 999,
  },

  questionScroll: {
    padding: 18,
    paddingBottom: 28,
    gap: 16,
  },
  metaBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  metaBadgeText: { fontSize: 12, fontWeight: '700' },
  questionText: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
  },
  optionsList: { gap: 10 },

  inlineError: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  inlineErrorText: { fontSize: 13, fontWeight: '600' },

  explanationCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 15,
    gap: 8,
  },
  explanationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  explanationTitle: { fontSize: 14.5, fontWeight: '800' },
  explanationBody: { fontSize: 13.5, lineHeight: 20 },

  footer: {
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  reviewFooterRow: {
    flexDirection: 'row',
    gap: 10,
  },
  navHalfBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  navHalfText: { fontSize: 14, fontWeight: '700' },
  navHalfBtnPrimary: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnFull: {
    width: '100%',
    minHeight: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
  ghostBtn: {
    width: '100%',
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostBtnText: { fontSize: 14, fontWeight: '700' },

  // Summary view
  summaryContent: {
    padding: 20,
    paddingBottom: 36,
    gap: 16,
  },
  summaryHero: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  awardRing: {
    width: 68,
    height: 68,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTitle: { fontSize: 22, fontWeight: '800' },
  summaryBigScore: { fontSize: 40, fontWeight: '900', letterSpacing: -1 },
  summarySub: { fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
  summaryStatsRow: {
    marginTop: 8,
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  summaryStatBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    alignItems: 'center',
    gap: 4,
  },
  summaryStatVal: { fontSize: 18, fontWeight: '800' },
  summaryStatLabel: { fontSize: 11.5, fontWeight: '600' },

  breakdownCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 4,
  },
  breakdownTitle: { fontSize: 15, fontWeight: '700', marginBottom: 6 },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    gap: 10,
  },
  breakdownTextCol: { flex: 1, gap: 2 },
  breakdownConcept: { fontSize: 14, fontWeight: '700' },
  breakdownType: { fontSize: 12 },
  summaryActions: { gap: 10 },
});

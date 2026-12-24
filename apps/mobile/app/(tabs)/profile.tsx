import { useAuth } from '@/context/AuthContext';
import { type ThemeMode, useTheme } from '@/context/ThemeContext';
import { updateMe } from '@/lib/api';
import { getInitials } from '@/lib/formatters';
import type { CodingLanguage } from '@/lib/types';
import {
  Bell,
  BookOpen,
  Check,
  Code2,
  Flame,
  GraduationCap,
  LogOut,
  Moon,
  Smartphone,
  Sun,
  Zap,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ProfileScreen() {
  const { colors, mode, setMode } = useTheme();
  const { profile, stats, refreshProfile, signOut } = useAuth();

  const [savingLang, setSavingLang] = useState(false);
  const [langFeedback, setLangFeedback] = useState<string | null>(null);
  const [langError, setLangError] = useState<string | null>(null);

  const currentLang: CodingLanguage =
    profile?.preferred_language === 'python' ? 'python' : 'cpp';

  const fullName =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() ||
    profile?.email ||
    'Elev';
  const initials = getInitials(
    profile?.first_name,
    profile?.last_name,
    profile?.email
  );

  async function handleSelectLanguage(nextLang: CodingLanguage) {
    if (!profile || nextLang === currentLang || savingLang) return;

    setSavingLang(true);
    setLangFeedback(null);
    setLangError(null);

    try {
      await updateMe({
        first_name: profile.first_name?.trim() || 'Elev',
        last_name: profile.last_name?.trim() || 'EduCode',
        bio: profile.bio ?? null,
        school: profile.school ?? null,
        grade_level: profile.grade_level ?? null,
        github_url: profile.github_url ?? null,
        preferred_language: nextLang,
      });

      await refreshProfile();
      setLangFeedback(
        `Salvat (${nextLang === 'python' ? 'Python 3' : 'C++ 17'}) și sincronizat cu profilul web.`
      );
    } catch (err) {
      setLangError(
        err instanceof Error
          ? err.message
          : 'Nu am putut salva limbajul preferat.'
      );
    } finally {
      setSavingLang(false);
    }
  }

  function handleConfirmLogout() {
    Alert.alert(
      'Deconectare',
      'Ești sigur că vrei să te deconectezi din contul EduCode AI?',
      [
        { text: 'Anulează', style: 'cancel' },
        {
          text: 'Deconectează-te',
          style: 'destructive',
          onPress: () => void signOut(),
        },
      ]
    );
  }

  const themeOptions: { key: ThemeMode; label: string; icon: typeof Sun }[] = [
    { key: 'system', label: 'Sistem', icon: Smartphone },
    { key: 'light', label: 'Luminos', icon: Sun },
    { key: 'dark', label: 'Întunecat', icon: Moon },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: colors.text }]}>Profil & Setări</Text>

        {/* Identity Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.identityRow}>
            <View style={[styles.avatar, { backgroundColor: colors.primaryBg }]}>
              <Text style={[styles.avatarText, { color: colors.primaryText }]}>
                {initials}
              </Text>
            </View>
            <View style={styles.identityInfo}>
              <View style={styles.nameRow}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                  {fullName}
                </Text>
                <View
                  style={[
                    styles.rolePill,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.rolePillText, { color: colors.muted }]}>
                    Elev
                  </Text>
                </View>
              </View>
              <Text style={[styles.email, { color: colors.muted }]} numberOfLines={1}>
                {profile?.email}
              </Text>
              {(profile?.school || profile?.grade_level) && (
                <Text style={[styles.schoolLine, { color: colors.muted }]}>
                  {[profile.grade_level, profile.school].filter(Boolean).join(' • ')}
                </Text>
              )}
            </View>
          </View>

          {/* 4-Stat Grid */}
          <View style={[styles.statsGrid, { borderTopColor: colors.border }]}>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <Zap size={15} color={colors.indigoSolid} />
              <Text style={[styles.statVal, { color: colors.text }]}>
                {profile?.xp_points ?? 0}
              </Text>
              <Text style={[styles.statLbl, { color: colors.muted }]}>XP Total</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <Flame size={15} color={colors.amberSolid} />
              <Text style={[styles.statVal, { color: colors.text }]}>
                {profile?.current_streak ?? 0}
              </Text>
              <Text style={[styles.statLbl, { color: colors.muted }]}>Zile streak</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <BookOpen size={15} color={colors.emeraldSolid} />
              <Text style={[styles.statVal, { color: colors.text }]}>
                {stats?.solved_problems_count ?? 0}
              </Text>
              <Text style={[styles.statLbl, { color: colors.muted }]}>Probleme web</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <GraduationCap size={15} color={colors.muted} />
              <Text style={[styles.statVal, { color: colors.text }]}>
                {stats?.classrooms_count ?? 0}
              </Text>
              <Text style={[styles.statLbl, { color: colors.muted }]}>Clase</Text>
            </View>
          </View>
        </View>

        {/* Preferred Coding Language Selector */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeaderBetween}>
            <View style={styles.sectionHeader}>
              <Code2 size={17} color={colors.indigoSolid} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Limbaj preferat pentru quiz-uri
              </Text>
            </View>
            {savingLang && <ActivityIndicator size="small" color={colors.text} />}
          </View>

          <Text style={[styles.sectionDesc, { color: colors.muted }]}>
            Fragmentele de cod din quiz-urile viitoare (și editorul de pe web) vor
            folosi acest limbaj.
          </Text>

          <View style={styles.segmentedRow}>
            {(
              [
                { key: 'cpp', label: 'C++ 17' },
                { key: 'python', label: 'Python 3' },
              ] as const
            ).map((opt) => {
              const active = currentLang === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  disabled={savingLang}
                  onPress={() => void handleSelectLanguage(opt.key)}
                  style={[
                    styles.segmentBtn,
                    active
                      ? {
                          backgroundColor: colors.primaryBg,
                          borderColor: colors.primaryBg,
                        }
                      : {
                          backgroundColor: colors.bg,
                          borderColor: colors.border,
                        },
                  ]}
                >
                  {active && <Check size={14} color={colors.primaryText} />}
                  <Text
                    style={[
                      styles.segmentBtnText,
                      { color: active ? colors.primaryText : colors.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {langFeedback && (
            <Text style={[styles.feedbackSuccess, { color: colors.emeraldText }]}>
              {langFeedback}
            </Text>
          )}
          {langError && (
            <Text style={[styles.feedbackError, { color: colors.roseText }]}>
              {langError}
            </Text>
          )}
        </View>

        {/* Theme Mode Selector */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeader}>
            <Sun size={17} color={colors.amberSolid} />
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Aspect aplicație
            </Text>
          </View>

          <View style={styles.segmentedRow}>
            {themeOptions.map((opt) => {
              const active = mode === opt.key;
              const Icon = opt.icon;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => void setMode(opt.key)}
                  style={[
                    styles.segmentBtn,
                    active
                      ? {
                          backgroundColor: colors.primaryBg,
                          borderColor: colors.primaryBg,
                        }
                      : {
                          backgroundColor: colors.bg,
                          borderColor: colors.border,
                        },
                  ]}
                >
                  <Icon
                    size={14}
                    color={active ? colors.primaryText : colors.muted}
                  />
                  <Text
                    style={[
                      styles.segmentBtnText,
                      { color: active ? colors.primaryText : colors.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Daily Reminder Preview (wired in Step 8) */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeaderBetween}>
            <View style={styles.sectionHeader}>
              <Bell size={17} color={colors.muted} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Reminder zilnic
              </Text>
            </View>
            <View
              style={[
                styles.rolePill,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.rolePillText, { color: colors.muted }]}>
                Pasul 8
              </Text>
            </View>
          </View>
          <Text style={[styles.sectionDesc, { color: colors.muted }]}>
            Notificările locale zilnice pentru menținerea streak-ului vor fi activate
            în pasul următor.
          </Text>
        </View>

        {/* Logout */}
        <Pressable
          onPress={handleConfirmLogout}
          style={({ pressed }) => [
            styles.logoutBtn,
            {
              backgroundColor: colors.roseBg,
              borderColor: colors.roseBorder,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <LogOut size={16} color={colors.roseText} />
          <Text style={[styles.logoutText, { color: colors.roseText }]}>
            Deconectare
          </Text>
        </Pressable>
      </ScrollView>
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
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },

  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 19, fontWeight: '800' },
  identityInfo: { flex: 1, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 18, fontWeight: '800', flexShrink: 1 },
  email: { fontSize: 13 },
  schoolLine: { fontSize: 12, marginTop: 1 },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  rolePillText: { fontSize: 11, fontWeight: '700' },

  statsGrid: {
    marginTop: 4,
    paddingTop: 14,
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statBox: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 12,
    padding: 12,
    gap: 3,
  },
  statVal: { fontSize: 18, fontWeight: '800', marginTop: 2 },
  statLbl: { fontSize: 11.5, fontWeight: '600' },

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

  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segmentBtnText: { fontSize: 13, fontWeight: '700' },
  feedbackSuccess: { fontSize: 12.5, fontWeight: '600' },
  feedbackError: { fontSize: 12.5, fontWeight: '600' },

  logoutBtn: {
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutText: { fontSize: 15, fontWeight: '700' },
});

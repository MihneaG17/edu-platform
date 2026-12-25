import { useAuth } from '@/context/AuthContext';
import { type ThemeMode, useTheme } from '@/context/ThemeContext';
import { getInitials } from '@/lib/formatters';
import {
  BookOpen,
  GraduationCap,
  LogOut,
  Monitor,
  Moon,
  Smartphone,
  Sun,
} from 'lucide-react-native';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function TeacherProfileScreen() {
  const { colors, mode, setMode } = useTheme();
  const { profile, stats, signOut } = useAuth();

  const fullName =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() ||
    profile?.email ||
    'Profesor';
  const initials = getInitials(
    profile?.first_name,
    profile?.last_name,
    profile?.email
  );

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
        <Text style={[styles.title, { color: colors.text }]}>Profil Profesor</Text>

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
                    {
                      backgroundColor: colors.indigoBg,
                      borderColor: colors.indigoBorder,
                    },
                  ]}
                >
                  <Text style={[styles.rolePillText, { color: colors.indigoText }]}>
                    Profesor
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

          <View style={[styles.statsRow, { borderTopColor: colors.border }]}>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <GraduationCap size={16} color={colors.indigoSolid} />
              <Text style={[styles.statVal, { color: colors.text }]}>
                {stats?.classrooms_count ?? 0}
              </Text>
              <Text style={[styles.statLbl, { color: colors.muted }]}>
                Clase create
              </Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <BookOpen size={16} color={colors.emeraldSolid} />
              <Text style={[styles.statVal, { color: colors.text }]}>
                {stats?.problems_created_count ?? 0}
              </Text>
              <Text style={[styles.statLbl, { color: colors.muted }]}>
                Probleme create
              </Text>
            </View>
          </View>
        </View>

        {/* Scope Info */}
        <View
          style={[
            styles.infoCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Monitor size={18} color={colors.indigoSolid} />
          <Text style={[styles.infoText, { color: colors.muted }]}>
            De pe mobil poți crea clase, consulta temele, problemele, materialele și
            analizele AI complete ale elevilor. Crearea de probleme, teme și încărcarea
            de materiale PDF rămân pe platforma web.
          </Text>
        </View>

        {/* Theme Mode */}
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

  statsRow: {
    marginTop: 4,
    paddingTop: 14,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 10,
  },
  statBox: {
    flex: 1,
    borderRadius: 12,
    padding: 12,
    gap: 3,
  },
  statVal: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  statLbl: { fontSize: 11.5, fontWeight: '600' },

  infoCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  infoText: { flex: 1, fontSize: 12.5, lineHeight: 19 },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 15.5, fontWeight: '700' },
  segmentedRow: { flexDirection: 'row', gap: 8 },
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

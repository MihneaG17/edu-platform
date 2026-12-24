import { useAuth } from '@/context/AuthContext';
import { CheckCircle2, Flame, RefreshCw, Zap } from 'lucide-react-native';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function HomeScreen() {
  const isDark = useColorScheme() === 'dark';
  const { profile, stats, isRefreshingProfile, refreshProfile } = useAuth();

  const colors = {
    bg: isDark ? '#09090B' : '#FAFAFA',
    surface: isDark ? '#141417' : '#FFFFFF',
    border: isDark ? '#27272A' : '#E4E4E7',
    text: isDark ? '#F4F4F5' : '#09090B',
    muted: isDark ? '#A1A1AA' : '#52525B',
    buttonBg: isDark ? '#F4F4F5' : '#18181B',
    buttonText: isDark ? '#09090B' : '#FFFFFF',
  };

  const firstName = profile?.first_name?.trim() || 'Elev';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshingProfile}
            onRefresh={() => void refreshProfile()}
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={[styles.greeting, { color: colors.text }]}>
              Salut, {firstName}!
            </Text>
            <Text style={[styles.subGreeting, { color: colors.muted }]}>
              {profile?.email}
            </Text>
          </View>
          <View style={styles.pillsRow}>
            <View style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Flame size={15} color="#F59E0B" />
              <Text style={[styles.pillText, { color: colors.text }]}>
                {profile?.current_streak ?? 0}
              </Text>
            </View>
            <View style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Zap size={15} color="#6366F1" />
              <Text style={[styles.pillText, { color: colors.text }]}>
                {profile?.xp_points ?? 0} XP
              </Text>
            </View>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.statusRow}>
            <CheckCircle2 size={20} color="#10B981" />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Autentificare & Sesiune Activă (Pasul 6)
            </Text>
          </View>
          <Text style={[styles.metaRow, { color: colors.muted }]}>
            Sesiunea ta Supabase este salvată criptat în SecureStore și profilul este sincronizat cu Laravel API.
          </Text>
          <Text style={[styles.metaRow, { color: colors.muted }]}>
            • Limbaj preferat: {profile?.preferred_language === 'python' ? 'Python 3' : 'C++ 17'}
            {'\n'}• Probleme rezolvate pe web: {stats?.solved_problems_count ?? 0}
            {'\n'}• Clase înscrise: {stats?.classrooms_count ?? 0}
          </Text>
          <Text style={[styles.metaRow, { color: colors.muted }]}>
            În Pasul 7 adăugăm aici cardul „Quiz-ul Zilei”, lacunele AI detectate de pe web și temele active.
          </Text>

          <Pressable
            onPress={() => void refreshProfile()}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: colors.buttonBg, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <RefreshCw size={16} color={colors.buttonText} />
            <Text style={[styles.buttonText, { color: colors.buttonText }]}>
              Reîmprospătează profilul
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 20, gap: 16 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  greeting: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  subGreeting: { fontSize: 12, marginTop: 2 },
  pillsRow: { flexDirection: 'row', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: { fontSize: 13, fontWeight: '700' },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  metaRow: { fontSize: 13, lineHeight: 20 },
  button: {
    marginTop: 6,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: { fontSize: 14, fontWeight: '700' },
});

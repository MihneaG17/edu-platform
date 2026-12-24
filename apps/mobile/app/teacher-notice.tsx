import { useAuth } from '@/context/AuthContext';
import { GraduationCap, LogOut, Monitor } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function TeacherNoticeScreen() {
  const isDark = useColorScheme() === 'dark';
  const { profile, signOut } = useAuth();

  const colors = {
    bg: isDark ? '#09090B' : '#FAFAFA',
    surface: isDark ? '#141417' : '#FFFFFF',
    border: isDark ? '#27272A' : '#E4E4E7',
    text: isDark ? '#F4F4F5' : '#09090B',
    muted: isDark ? '#A1A1AA' : '#52525B',
    accentBg: isDark ? 'rgba(99, 102, 241, 0.18)' : '#EEF2FF',
    accentText: isDark ? '#A5B4FC' : '#4338CA',
    primaryBg: isDark ? '#F4F4F5' : '#18181B',
    primaryText: isDark ? '#09090B' : '#FFFFFF',
  };

  const fullName =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() ||
    profile?.email ||
    'Profesor';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <View style={styles.container}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.iconWrap, { backgroundColor: colors.accentBg }]}>
            <GraduationCap size={28} color={colors.accentText} />
          </View>

          <Text style={[styles.title, { color: colors.text }]}>
            Cont de Profesor detectat
          </Text>
          <Text style={[styles.identity, { color: colors.muted }]}>
            Conectat ca {fullName}
          </Text>

          <Text style={[styles.body, { color: colors.muted }]}>
            Aplicația mobilă EduCode AI este un companion de micro-learning dedicat
            elevilor (quiz-uri zilnice generate pe baza lacunelor detectate de Agentul AI).
          </Text>

          <View
            style={[
              styles.infoBox,
              { borderColor: colors.border, backgroundColor: colors.bg },
            ]}
          >
            <Monitor size={18} color={colors.text} />
            <Text style={[styles.infoText, { color: colors.text }]}>
              Pentru Dashboard-ul Analitic, gestiunea claselor, temelor și materialelor
              RAG, folosește platforma web EduCode AI.
            </Text>
          </View>

          <Pressable
            onPress={() => void signOut()}
            style={({ pressed }) => [
              styles.logoutBtn,
              { backgroundColor: colors.primaryBg, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <LogOut size={16} color={colors.primaryText} />
            <Text style={[styles.logoutText, { color: colors.primaryText }]}>
              Deconectează-te
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  identity: {
    fontSize: 13,
    fontWeight: '600',
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  infoBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  logoutBtn: {
    marginTop: 6,
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutText: {
    fontSize: 15,
    fontWeight: '700',
  },
});

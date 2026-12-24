import { useAuth } from '@/context/AuthContext';
import { LogOut } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ProfileScreen() {
  const isDark = useColorScheme() === 'dark';
  const { profile, signOut } = useAuth();

  const colors = {
    bg: isDark ? '#09090B' : '#FAFAFA',
    surface: isDark ? '#141417' : '#FFFFFF',
    border: isDark ? '#27272A' : '#E4E4E7',
    text: isDark ? '#F4F4F5' : '#09090B',
    muted: isDark ? '#A1A1AA' : '#52525B',
    dangerBg: isDark ? 'rgba(244, 63, 94, 0.16)' : '#FFF1F2',
    dangerBorder: isDark ? 'rgba(244, 63, 94, 0.35)' : '#FECDD3',
    dangerText: isDark ? '#FDA4AF' : '#BE123C',
  };

  const fullName =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() ||
    profile?.email ||
    'Elev';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <View style={styles.container}>
        <Text style={[styles.title, { color: colors.text }]}>Profil</Text>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.name, { color: colors.text }]}>{fullName}</Text>
          <Text style={[styles.email, { color: colors.muted }]}>{profile?.email}</Text>
          <Text style={[styles.meta, { color: colors.muted }]}>
            XP: {profile?.xp_points ?? 0} • Streak: {profile?.current_streak ?? 0} zile
          </Text>
        </View>

        <Pressable
          onPress={() => void signOut()}
          style={({ pressed }) => [
            styles.logoutBtn,
            {
              backgroundColor: colors.dangerBg,
              borderColor: colors.dangerBorder,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <LogOut size={16} color={colors.dangerText} />
          <Text style={[styles.logoutText, { color: colors.dangerText }]}>
            Deconectare
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 20, gap: 14 },
  title: { fontSize: 24, fontWeight: '800' },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 6,
  },
  name: { fontSize: 18, fontWeight: '700' },
  email: { fontSize: 13 },
  meta: { fontSize: 13, marginTop: 4 },
  logoutBtn: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutText: { fontSize: 14, fontWeight: '700' },
});

import { ENV, isSupabaseConfigured } from '@/lib/env';
import { CheckCircle2, RefreshCw, WifiOff } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type HealthPayload = {
  status: string;
  service: string;
  php_version?: string;
  laravel_version?: string;
};

export default function HomeScreen() {
  const isDark = useColorScheme() === 'dark';
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checkApiHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);

    try {
      const response = await fetch(`${ENV.apiUrl}/api/health`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as HealthPayload;
      setHealth(data);
    } catch (err) {
      setHealth(null);
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Timeout la conectarea cu API-ul Laravel.'
          : err instanceof Error
            ? err.message
            : 'Eroare de conexiune.';
      setError(message);
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkApiHealth();
  }, [checkApiHealth]);

  const colors = {
    bg: isDark ? '#09090B' : '#FAFAFA',
    surface: isDark ? '#141417' : '#FFFFFF',
    border: isDark ? '#27272A' : '#E4E4E7',
    text: isDark ? '#F4F4F5' : '#09090B',
    muted: isDark ? '#A1A1AA' : '#52525B',
    buttonBg: isDark ? '#F4F4F5' : '#18181B',
    buttonText: isDark ? '#09090B' : '#FFFFFF',
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={[styles.brand, { color: colors.text }]}>EduCode AI</Text>
          <View style={[styles.badge, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text style={[styles.badgeText, { color: colors.muted }]}>Mobile SDK 58</Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            Conexiune Backend API
          </Text>
          <Text style={[styles.urlText, { color: colors.muted }]}>
            {ENV.apiUrl}/api/health
          </Text>

          {loading ? (
            <View style={styles.statusRow}>
              <ActivityIndicator size="small" color={colors.text} />
              <Text style={[styles.statusText, { color: colors.muted }]}>
                Se verifică conexiunea...
              </Text>
            </View>
          ) : health ? (
            <View style={styles.statusRow}>
              <CheckCircle2 size={20} color="#10B981" />
              <Text style={[styles.statusText, { color: '#10B981', fontWeight: '600' }]}>
                Conectat ({health.service} • Laravel {health.laravel_version ?? 'OK'})
              </Text>
            </View>
          ) : (
            <View style={styles.errorBox}>
              <View style={styles.statusRow}>
                <WifiOff size={20} color="#F43F5E" />
                <Text style={[styles.statusText, { color: '#F43F5E', fontWeight: '600' }]}>
                  Indisponibil: {error}
                </Text>
              </View>
              <Text style={[styles.hintText, { color: colors.muted }]}>
                Pornește API-ul pe PC cu:{'\n'}
                php artisan serve --host=0.0.0.0 --port=8000{'\n'}
                și setează EXPO_PUBLIC_API_URL în apps/mobile/.env
              </Text>
            </View>
          )}

          <Pressable
            onPress={() => void checkApiHealth()}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: colors.buttonBg, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <RefreshCw size={16} color={colors.buttonText} />
            <Text style={[styles.buttonText, { color: colors.buttonText }]}>
              Reverifică conexiunea
            </Text>
          </Pressable>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Configurare Mediu</Text>
          <Text style={[styles.metaRow, { color: colors.muted }]}>
            Supabase Auth: {isSupabaseConfigured() ? 'Configurat' : 'Neconfigurat (.env)'}
          </Text>
          <Text style={[styles.metaRow, { color: colors.muted }]}>
            Următorul pas: Autentificare mobilă (Pasul 6) & Quiz-ul Zilei (Pasul 7).
          </Text>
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
    marginBottom: 4,
  },
  brand: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: { fontSize: 12, fontWeight: '600' },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  urlText: { fontSize: 13, fontFamily: 'monospace' },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  statusText: { fontSize: 14, flexShrink: 1 },
  errorBox: { gap: 8 },
  hintText: { fontSize: 12, lineHeight: 18 },
  button: {
    marginTop: 8,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: { fontSize: 14, fontWeight: '700' },
  metaRow: { fontSize: 13, lineHeight: 20 },
});

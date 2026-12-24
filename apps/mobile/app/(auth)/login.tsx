import { useAuth } from '@/context/AuthContext';
import { isSupabaseConfigured } from '@/lib/env';
import { AlertTriangle, Eye, EyeOff, Lock, Mail, Sparkles } from 'lucide-react-native';
import { type ComponentRef, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function LoginScreen() {
  const isDark = useColorScheme() === 'dark';
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const configured = isSupabaseConfigured();

  const colors = {
    bg: isDark ? '#09090B' : '#FAFAFA',
    surface: isDark ? '#141417' : '#FFFFFF',
    inputBg: isDark ? '#09090B' : '#FFFFFF',
    border: isDark ? '#27272A' : '#E4E4E7',
    inputBorder: isDark ? '#3F3F46' : '#D4D4D8',
    text: isDark ? '#F4F4F5' : '#09090B',
    muted: isDark ? '#A1A1AA' : '#52525B',
    placeholder: isDark ? '#71717A' : '#A1A1AA',
    primaryBg: isDark ? '#F4F4F5' : '#18181B',
    primaryText: isDark ? '#09090B' : '#FFFFFF',
    errorBg: isDark ? 'rgba(244, 63, 94, 0.16)' : '#FFF1F2',
    errorBorder: isDark ? 'rgba(244, 63, 94, 0.35)' : '#FECDD3',
    errorText: isDark ? '#FDA4AF' : '#BE123C',
    warnBg: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FFFBEB',
    warnBorder: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
    warnText: isDark ? '#FCD34D' : '#B45309',
  };

  async function handleSubmit() {
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const result = await signIn(email, password);
      if (!result.ok) {
        setError(result.error ?? 'Autentificarea a eșuat.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brandBlock}>
            <View
              style={[
                styles.logoBadge,
                { backgroundColor: colors.primaryBg },
              ]}
            >
              <Sparkles size={24} color={colors.primaryText} />
            </View>
            <Text style={[styles.brandTitle, { color: colors.text }]}>EduCode AI</Text>
            <Text style={[styles.brandSubtitle, { color: colors.muted }]}>
              Antrenament zilnic de 3 minute pe baza activității tale de pe platforma web.
            </Text>
          </View>

          {!configured && (
            <View
              style={[
                styles.alertBox,
                { backgroundColor: colors.warnBg, borderColor: colors.warnBorder },
              ]}
            >
              <AlertTriangle size={18} color={colors.warnText} />
              <Text style={[styles.alertText, { color: colors.warnText }]}>
                Lipsesc cheile EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY în
                apps/mobile/.env.
              </Text>
            </View>
          )}

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardHeading, { color: colors.text }]}>
              Autentificare în cont
            </Text>

            {error && (
              <View
                style={[
                  styles.alertBox,
                  { backgroundColor: colors.errorBg, borderColor: colors.errorBorder },
                ]}
              >
                <Text style={[styles.alertText, { color: colors.errorText }]}>{error}</Text>
              </View>
            )}

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.muted }]}>Email</Text>
              <View
                style={[
                  styles.inputWrap,
                  { backgroundColor: colors.inputBg, borderColor: colors.inputBorder },
                ]}
              >
                <Mail size={18} color={colors.placeholder} />
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="elev@exemplu.ro"
                  placeholderTextColor={colors.placeholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  returnKeyType="next"
                  editable={!submitting}
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  style={[styles.input, { color: colors.text }]}
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.muted }]}>Parolă</Text>
              <View
                style={[
                  styles.inputWrap,
                  { backgroundColor: colors.inputBg, borderColor: colors.inputBorder },
                ]}
              >
                <Lock size={18} color={colors.placeholder} />
                <TextInput
                  ref={passwordRef}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor={colors.placeholder}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="password"
                  returnKeyType="done"
                  editable={!submitting}
                  onSubmitEditing={() => void handleSubmit()}
                  style={[styles.input, { color: colors.text }]}
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={10}
                  accessibilityLabel={showPassword ? 'Ascunde parola' : 'Arată parola'}
                >
                  {showPassword ? (
                    <EyeOff size={18} color={colors.placeholder} />
                  ) : (
                    <Eye size={18} color={colors.placeholder} />
                  )}
                </Pressable>
              </View>
            </View>

            <Pressable
              onPress={() => void handleSubmit()}
              disabled={submitting || !configured}
              style={({ pressed }) => [
                styles.submitButton,
                {
                  backgroundColor: colors.primaryBg,
                  opacity: submitting || !configured ? 0.55 : pressed ? 0.85 : 1,
                },
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.primaryText} />
              ) : (
                <Text style={[styles.submitButtonText, { color: colors.primaryText }]}>
                  Autentifică-te
                </Text>
              )}
            </Pressable>
          </View>

          <Text style={[styles.footerNote, { color: colors.muted }]}>
            Folosește același cont de elev creat pe platforma web EduCode AI.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 32,
    gap: 20,
  },
  brandBlock: {
    alignItems: 'center',
    gap: 10,
  },
  logoBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  brandSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 300,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  cardHeading: {
    fontSize: 17,
    fontWeight: '700',
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 48,
    gap: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  alertText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  submitButton: {
    marginTop: 4,
    borderRadius: 12,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  footerNote: {
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 16,
  },
});

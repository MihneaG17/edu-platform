import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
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
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function LoginScreen() {
  const { isDark, colors: themeColors } = useTheme();
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const configured = isSupabaseConfigured();

  const colors = {
    bg: themeColors.bg,
    surface: themeColors.surface,
    inputBg: isDark ? '#09090B' : '#FFFFFF',
    border: themeColors.border,
    inputBorder: themeColors.borderStrong,
    text: themeColors.text,
    muted: themeColors.muted,
    placeholder: isDark ? '#71717A' : '#A1A1AA',
    primaryBg: themeColors.primaryBg,
    primaryText: themeColors.primaryText,
    errorBg: themeColors.roseBg,
    errorBorder: themeColors.roseBorder,
    errorText: themeColors.roseText,
    warnBg: themeColors.amberBg,
    warnBorder: themeColors.amberBorder,
    warnText: themeColors.amberText,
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
              Micro-learning zilnic pentru elevi și analize AI în timp real pentru profesori.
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
            Folosește același cont de elev sau profesor creat pe platforma web EduCode AI.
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

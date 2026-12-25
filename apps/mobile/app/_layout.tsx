import { AuthProvider, useAuth } from '@/context/AuthContext';
import { DashboardProvider } from '@/context/DashboardContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { ENV } from '@/lib/env';
import { type Href, Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LogOut, RefreshCw, Sparkles, WifiOff } from 'lucide-react-native';
import { useEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

function AuthGate() {
  const { isDark, colors } = useTheme();
  const router = useRouter();
  const segments = useSegments();
  const {
    session,
    profile,
    isLoading,
    isRefreshingProfile,
    profileError,
    refreshProfile,
    signOut,
  } = useAuth();

  useEffect(() => {
    if (isLoading) return;

    const firstSegment: string | undefined = segments[0];
    const inAuthGroup = firstSegment === '(auth)';
    const inTeacherArea = firstSegment === '(teacher)' || firstSegment === 'teacher';

    if (!session) {
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
      return;
    }

    if (!profile) {
      return;
    }

    if (profile.role === 'teacher') {
      if (!inTeacherArea) {
        router.replace('/(teacher)' as Href);
      }
      return;
    }

    if (inAuthGroup || inTeacherArea) {
      router.replace('/(tabs)');
    }
  }, [isLoading, session, profile, segments, router]);

  if (isLoading || (session && !profile && !profileError)) {
    return (
      <SafeAreaView style={[styles.centerSafe, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={[styles.splashIcon, { backgroundColor: colors.primaryBg }]}>
          <Sparkles size={26} color={colors.primaryText} />
        </View>
        <Text style={[styles.splashTitle, { color: colors.text }]}>EduCode AI</Text>
        <ActivityIndicator size="small" color={colors.muted} style={{ marginTop: 12 }} />
      </SafeAreaView>
    );
  }

  if (session && !profile && profileError) {
    return (
      <SafeAreaView style={[styles.centerSafe, { backgroundColor: colors.bg, padding: 20 }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View
          style={[
            styles.recoveryCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <WifiOff size={28} color={colors.roseSolid} />
          <Text style={[styles.recoveryTitle, { color: colors.text }]}>
            Conexiune indisponibilă
          </Text>
          <Text style={[styles.recoveryText, { color: colors.muted }]}>
            {profileError}
          </Text>
          <Text style={[styles.recoveryUrl, { color: colors.muted }]}>
            API: {ENV.apiUrl}
          </Text>

          <Pressable
            onPress={() => void refreshProfile()}
            disabled={isRefreshingProfile}
            style={({ pressed }) => [
              styles.primaryBtn,
              {
                backgroundColor: colors.primaryBg,
                opacity: pressed || isRefreshingProfile ? 0.7 : 1,
              },
            ]}
          >
            {isRefreshingProfile ? (
              <ActivityIndicator size="small" color={colors.primaryText} />
            ) : (
              <>
                <RefreshCw size={16} color={colors.primaryText} />
                <Text style={[styles.primaryBtnText, { color: colors.primaryText }]}>
                  Reîncearcă conectarea
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            onPress={() => void signOut()}
            style={({ pressed }) => [
              styles.secondaryBtn,
              { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <LogOut size={15} color={colors.muted} />
            <Text style={[styles.secondaryBtnText, { color: colors.muted }]}>
              Deconectare
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="(teacher)" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen
          name="quiz/[id]"
          options={{
            presentation: 'card',
            gestureEnabled: false,
          }}
        />
        <Stack.Screen name="teacher/classroom/[id]/index" />
        <Stack.Screen name="teacher/classroom/[id]/analytics" />
        <Stack.Screen name="teacher/classroom/[id]/student/[studentId]" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <DashboardProvider>
            <AuthGate />
          </DashboardProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centerSafe: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  splashTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  recoveryCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 18,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  recoveryTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 4,
  },
  recoveryText: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  recoveryUrl: {
    fontSize: 12,
    fontFamily: 'monospace',
  },
  primaryBtn: {
    marginTop: 8,
    width: '100%',
    minHeight: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    width: '100%',
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});

import { ApiError, fetchMe } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import type { Profile, ProfileStats } from '@/lib/types';
import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

interface SignInResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  stats: ProfileStats | null;
  isLoading: boolean;
  isRefreshingProfile: boolean;
  profileError: string | null;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  patchProfile: (patch: Partial<Pick<Profile, 'xp_points' | 'current_streak' | 'last_active_date' | 'preferred_language'>>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapSupabaseAuthError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Email sau parolă incorectă. Verifică datele contului tău EduCode AI.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Adresa de email nu a fost confirmată încă. Verifică inbox-ul.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Prea multe încercări de autentificare. Încearcă din nou peste un minut.';
  }
  if (lower.includes('network') || lower.includes('fetch')) {
    return 'Eroare de conexiune la serviciul de autentificare. Verifică accesul la internet.';
  }
  return rawMessage;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshingProfile, setIsRefreshingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfile = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) {
      setProfile(null);
      setStats(null);
      setProfileError(null);
      return;
    }

    setIsRefreshingProfile(true);
    setProfileError(null);

    try {
      const data = await fetchMe();
      setProfile(data.profile);
      setStats(data.stats);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSession(null);
        setProfile(null);
        setStats(null);
        setProfileError(null);
        return;
      }

      const message =
        err instanceof Error
          ? err.message
          : 'Nu am putut încărca profilul de pe server.';
      setProfileError(message);
    } finally {
      setIsRefreshingProfile(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      if (!isSupabaseConfigured()) {
        if (mounted) {
          setIsLoading(false);
        }
        return;
      }

      try {
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        const currentSession = data.session ?? null;
        setSession(currentSession);
        if (currentSession) {
          await loadProfile(currentSession);
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    void bootstrap();

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);

      if (!nextSession) {
        setProfile(null);
        setStats(null);
        setProfileError(null);
        return;
      }

      void loadProfile(nextSession);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<SignInResult> => {
      if (!isSupabaseConfigured()) {
        return {
          ok: false,
          error:
            'Supabase nu este configurat. Verifică EXPO_PUBLIC_SUPABASE_URL și EXPO_PUBLIC_SUPABASE_ANON_KEY în apps/mobile/.env.',
        };
      }

      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) {
        return { ok: false, error: 'Te rugăm să completezi email-ul și parola.' };
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error || !data.session) {
        return {
          ok: false,
          error: mapSupabaseAuthError(error?.message ?? 'Autentificarea a eșuat.'),
        };
      }

      setSession(data.session);
      await loadProfile(data.session);
      return { ok: true };
    },
    [loadProfile]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut().catch(() => undefined);
    setSession(null);
    setProfile(null);
    setStats(null);
    setProfileError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadProfile(session);
  }, [loadProfile, session]);

  const patchProfile = useCallback(
    (
      patch: Partial<
        Pick<
          Profile,
          'xp_points' | 'current_streak' | 'last_active_date' | 'preferred_language'
        >
      >
    ) => {
      setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
    },
    []
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      stats,
      isLoading,
      isRefreshingProfile,
      profileError,
      signIn,
      signOut,
      refreshProfile,
      patchProfile,
    }),
    [
      session,
      profile,
      stats,
      isLoading,
      isRefreshingProfile,
      profileError,
      signIn,
      signOut,
      refreshProfile,
      patchProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth trebuie folosit în interiorul <AuthProvider>.');
  }
  return ctx;
}

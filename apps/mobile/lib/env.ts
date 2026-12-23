export const ENV = {
  supabaseUrl: (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim(),
  supabaseAnonKey: (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim(),
  apiUrl: (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000')
    .trim()
    .replace(/\/+$/, ''),
} as const;

export function isSupabaseConfigured(): boolean {
  return ENV.supabaseUrl.length > 0 && ENV.supabaseAnonKey.length > 0;
}

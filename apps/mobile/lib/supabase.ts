import { ENV, isSupabaseConfigured } from '@/lib/env';
import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

/**
 * Expo SecureStore enforces a ~2048-byte limit per key on Android/iOS.
 * Supabase session payloads (JWT + refresh token + user metadata) often exceed this.
 * ChunkedSecureStore transparently splits large values into encrypted 1800-char chunks.
 */
const CHUNK_SIZE = 1800;

function sanitizeSecureStoreKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

const ChunkedSecureStore: SupportedStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    }

    const safeKey = sanitizeSecureStoreKey(key);
    const countRaw = await SecureStore.getItemAsync(`${safeKey}__count`);

    if (countRaw !== null) {
      const count = Number.parseInt(countRaw, 10);
      if (!Number.isFinite(count) || count <= 0) {
        return null;
      }

      const chunks: string[] = [];
      for (let i = 0; i < count; i++) {
        const part = await SecureStore.getItemAsync(`${safeKey}__chunk_${i}`);
        if (part === null) {
          return null;
        }
        chunks.push(part);
      }

      return chunks.join('');
    }

    return SecureStore.getItemAsync(safeKey);
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(key, value);
        }
      } catch {
        // Ignore storage quota errors in web preview
      }
      return;
    }

    const safeKey = sanitizeSecureStoreKey(key);
    const prevCountRaw = await SecureStore.getItemAsync(`${safeKey}__count`);
    const prevCount = prevCountRaw ? Number.parseInt(prevCountRaw, 10) : 0;

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(safeKey, value);
      if (prevCount > 0) {
        await SecureStore.deleteItemAsync(`${safeKey}__count`);
        for (let i = 0; i < prevCount; i++) {
          await SecureStore.deleteItemAsync(`${safeKey}__chunk_${i}`);
        }
      }
      return;
    }

    const chunks: string[] = [];
    for (let offset = 0; offset < value.length; offset += CHUNK_SIZE) {
      chunks.push(value.slice(offset, offset + CHUNK_SIZE));
    }

    await SecureStore.deleteItemAsync(safeKey).catch(() => undefined);

    for (let i = 0; i < chunks.length; i++) {
      await SecureStore.setItemAsync(`${safeKey}__chunk_${i}`, chunks[i]);
    }
    await SecureStore.setItemAsync(`${safeKey}__count`, String(chunks.length));

    for (let i = chunks.length; i < prevCount; i++) {
      await SecureStore.deleteItemAsync(`${safeKey}__chunk_${i}`);
    }
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(key);
        }
      } catch {
        // Ignore web storage errors
      }
      return;
    }

    const safeKey = sanitizeSecureStoreKey(key);
    const countRaw = await SecureStore.getItemAsync(`${safeKey}__count`);
    const count = countRaw ? Number.parseInt(countRaw, 10) : 0;

    await SecureStore.deleteItemAsync(safeKey).catch(() => undefined);
    await SecureStore.deleteItemAsync(`${safeKey}__count`).catch(() => undefined);

    for (let i = 0; i < count; i++) {
      await SecureStore.deleteItemAsync(`${safeKey}__chunk_${i}`).catch(() => undefined);
    }
  },
};

const fallbackUrl = 'https://placeholder.supabase.co';
const fallbackAnonKey = 'placeholder-anon-key';

export const supabase = createClient(
  isSupabaseConfigured() ? ENV.supabaseUrl : fallbackUrl,
  isSupabaseConfigured() ? ENV.supabaseAnonKey : fallbackAnonKey,
  {
    auth: {
      storage: ChunkedSecureStore,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);

// Keep Supabase token auto-refresh active only while the app is in the foreground
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}

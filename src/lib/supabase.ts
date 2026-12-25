import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

export interface SupabaseRuntimeConfig {
  supabaseUrl: string;
  supabasePublishableKey: string;
}

let cachedConfig: SupabaseRuntimeConfig | null = null;
let supabaseClientPromise: Promise<SupabaseClient> | null = null;
let supabaseClientInstance: SupabaseClient | null = null;

export async function fetchAuthConfig(): Promise<SupabaseRuntimeConfig> {
  if (cachedConfig) return cachedConfig;

  const res = await fetch("/api/auth/config");
  const data = res.ok ? await res.json() : {};

  const supabaseUrl =
    data.supabaseUrl || (import.meta as any).env?.VITE_SUPABASE_URL || "";
  const supabasePublishableKey =
    data.supabasePublishableKey ||
    (import.meta as any).env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
    "";

  cachedConfig = { supabaseUrl, supabasePublishableKey };
  return cachedConfig;
}

export async function getSupabaseClient(): Promise<SupabaseClient> {
  if (supabaseClientInstance) return supabaseClientInstance;
  if (!supabaseClientPromise) {
    supabaseClientPromise = fetchAuthConfig().then((cfg) => {
      if (!cfg.supabaseUrl || !cfg.supabasePublishableKey) {
        throw new Error(
          "Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.local."
        );
      }
      supabaseClientInstance = createClient(
        cfg.supabaseUrl,
        cfg.supabasePublishableKey,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        }
      );
      return supabaseClientInstance;
    });
  }
  return supabaseClientPromise;
}

export async function getAccessToken(): Promise<string | null> {
  const supabase = await getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export interface ArgusUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  picture?: string;
}

export function mapSupabaseUser(user: User | null): ArgusUser | null {
  if (!user) return null;
  const meta = (user.user_metadata || {}) as Record<string, any>;
  const displayName =
    meta.full_name ||
    meta.name ||
    (user.email ? user.email.split("@")[0] : "Scholar");
  return {
    id: user.id,
    uid: user.id,
    email: user.email || "",
    displayName,
    picture: meta.avatar_url || meta.picture || "",
  };
}

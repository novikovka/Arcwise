import { createClient } from "@supabase/supabase-js";
import { readSupabaseConfig } from "./supabase-config";
export const supabaseConfig = readSupabaseConfig(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);
export const supabase = supabaseConfig.configured
  ? createClient(supabaseConfig.url, supabaseConfig.key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

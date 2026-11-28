import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/*
 * Supabase is used only from the app's server. The secret key gives full access, so it must stay in
 * .env.local / the hosting provider's settings and never reach a browser. Without it the app keeps
 * working from the data folder on this computer.
 */
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const PUBLISHABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;

export const supabaseOn = !!(URL && PUBLISHABLE && SECRET);

let admin: SupabaseClient | null = null;
/** Full-access client (server only). */
export function sbAdmin() {
  if (!supabaseOn) throw new Error("Supabase is not configured");
  admin ??= createClient(URL!, SECRET!, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

/** Public-key client, used to check an email + password. */
export function sbPublic() {
  if (!supabaseOn) throw new Error("Supabase is not configured");
  return createClient(URL!, PUBLISHABLE!, { auth: { persistSession: false, autoRefreshToken: false } });
}

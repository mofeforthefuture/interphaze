// Values come from .env.local (see .env.example).
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

// With no keys the app runs in demo mode: data is kept only in this browser.
export const isDemo = !SUPABASE_URL || !SUPABASE_ANON_KEY;

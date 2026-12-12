interface ImportMetaEnv {
  /** "api" uses the real backend for sign-in and leads; anything else is the demo. */
  readonly VITE_DATA?: string;
  readonly VITE_API_URL: string;
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_ROUTER?: string;
}

/** Worker bindings: plain variables and secrets set per environment (wrangler.jsonc, dashboard, or .dev.vars locally). */
export type Env = {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  /** Comma-separated list of browser origins allowed to call the API. */
  API_ALLOWED_ORIGINS: string;
};

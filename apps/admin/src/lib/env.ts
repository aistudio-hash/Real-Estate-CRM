/** Public settings, inlined at build time. "api" uses the real backend; anything else is the demo. */
export const env = {
  data: (process.env.NEXT_PUBLIC_DATA === 'api' ? 'api' : 'mock') as 'api' | 'mock',
  apiUrl: process.env.NEXT_PUBLIC_API_URL || '/api/v1',
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
};

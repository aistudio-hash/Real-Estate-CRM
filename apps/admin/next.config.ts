import type { NextConfig } from 'next';

// NEXT_PUBLIC_EXPORT=1 builds the static demo preview (replaces the old hash-routed Vite build, decision D23).
const exporting = process.env.NEXT_PUBLIC_EXPORT === '1';

const config: NextConfig = {
  transpilePackages: ['@fms/shared', '@fms/design-tokens', '@fms/api'],
  typedRoutes: false,
  ...(exporting ? { output: 'export', basePath: process.env.PREVIEW_BASE_PATH ?? '', trailingSlash: true, images: { unoptimized: true } } : {}),
};

export default config;

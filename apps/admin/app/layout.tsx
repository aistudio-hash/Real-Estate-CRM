import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/600.css';
import '@fontsource/noto-sans-gujarati/400.css';
import '@fontsource/noto-sans-gujarati/600.css';
import '@/styles/index.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Real Estate Funnel Management System',
  other: { 'claude:search': 'Real estate funnel management admin app: Super Admin platform overview, business management, users, integrations, audit log and settings; business dashboard, leads, pipeline, inbox, AI calling, automations, projects, websites, site visits, reports and team.' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, colorScheme: 'light dark' };

// Applies the saved theme before first paint, so dark mode never flashes light.
const themeScript = "try { var t = localStorage.getItem('fms-theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) {}";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}

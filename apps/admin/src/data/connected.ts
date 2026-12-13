/**
 * What is real in real-data mode (NEXT_PUBLIC_DATA=api), and when the rest arrives. The demo is fully "connected"
 * (it is all simulated and labelled so). One list, used by the repositories, the screens and the docs (docs/STATUS.md).
 */
import { env } from '@/lib/env';

export const AREAS = {
  leads: { name: 'Leads', arrives: '' },
  pipeline: { name: 'Pipeline', arrives: '' },
  dashboard: { name: 'Dashboard numbers', arrives: 'backend phase 1 (dashboard)' },
  projects: { name: 'Projects', arrives: '' },
  team: { name: 'Team', arrives: '' },
  invites: { name: 'Team invites', arrives: 'backend phase 1 (invites, plan 4 follow-up)' },
  settings: { name: 'Business settings', arrives: 'backend phase 1 (settings)' },
  platform: { name: 'Platform administration', arrives: '' },
  platformSettings: { name: 'Integrations and platform settings', arrives: 'backend phase 6 (system health) and the settings plan' },
  sources: { name: 'Lead sources', arrives: 'backend phase 2 (lead capture)' },
  inbox: { name: 'Inbox', arrives: 'backend phase 3 (WhatsApp, SMS and e-mail)' },
  automations: { name: 'Automations and follow-ups', arrives: 'backend phase 4 (follow-ups and automations)' },
  calling: { name: 'AI calling', arrives: 'backend phase 5 (AI calling)' },
  websites: { name: 'Project websites', arrives: 'backend phase 6 (websites)' },
  siteVisits: { name: 'Site visits', arrives: 'backend phase 6 (site visits)' },
  reports: { name: 'Reports', arrives: 'backend phase 6 (reports)' },
  health: { name: 'System health', arrives: 'backend phase 6 (system health)' },
} as const;
export type Area = keyof typeof AREAS;

export const isConnected = (area: Area) => env.data !== 'api' || AREAS[area].arrives === '';

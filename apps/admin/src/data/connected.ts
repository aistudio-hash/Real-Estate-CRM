/**
 * What is real in real-data mode (NEXT_PUBLIC_DATA=api), and when the rest arrives. The demo is fully "connected"
 * (it is all simulated and labelled so). One list, used by the repositories, the screens and the docs (docs/STATUS.md).
 */
import { env } from '@/lib/env';

export const AREAS = {
  leads: { name: 'Leads', arrives: '' },
  pipeline: { name: 'Pipeline', arrives: '' },
  dashboard: { name: 'Dashboard numbers', arrives: '' },
  projects: { name: 'Projects', arrives: '' },
  team: { name: 'Team', arrives: '' },
  invites: { name: 'Team invites', arrives: '' },
  settings: { name: 'Business settings', arrives: '' },
  platform: { name: 'Platform administration', arrives: '' },
  platformSettings: { name: 'Integrations and platform settings', arrives: 'backend phase 6 (system health) and the settings plan' },
  billing: { name: 'Billing and dues', arrives: 'the billing database update' },
  amuwaTeam: { name: 'Amuwa team', arrives: 'the billing database update' },
  work: { name: 'Team tasks and project updates', arrives: 'the team database update' },
  features: { name: 'Feature switches', arrives: 'the feature switch database update' },
  requests: { name: 'Client requests', arrives: 'the client requests database update' },
  brands: { name: 'Client branding', arrives: 'the branding database update' },
  sources: { name: 'Lead sources', arrives: '' },
  inbox: { name: 'Inbox', arrives: 'backend phase 3 (WhatsApp, SMS and e-mail)' },
  followUps: { name: 'Follow-up cycle (tracking only, nothing is sent yet)', arrives: '' },
  automations: { name: 'Automations', arrives: 'backend phase 4 (automations, after messaging in phase 3)' },
  calling: { name: 'AI calling', arrives: 'backend phase 5 (AI calling)' },
  websites: { name: 'Project websites', arrives: 'backend phase 6 (websites)' },
  siteVisits: { name: 'Site visits', arrives: '' },
  reports: { name: 'Reports', arrives: '' },
  health: { name: 'System health', arrives: '' },
} as const;
export type Area = keyof typeof AREAS;

export const isConnected = (area: Area) => env.data !== 'api' || AREAS[area].arrives === '';

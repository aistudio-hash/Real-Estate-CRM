/** Fictional platform-level demo data (Super Admin views). No real companies or people. */
import type { AuditEvent, BusinessDetail, Integration, PlatformSettings, PlatformStats, ProjectDetail, User } from '../types';
import { projects } from './dataset';

export const businessDetails: BusinessDetail[] = [
  { id: 'b1', name: 'Sahyadri Developers', city: 'Navi Mumbai', status: 'active', legalName: 'Sahyadri Developers Pvt. Ltd.', ownerName: 'Kavya Rao', ownerEmail: 'kavya@sahyadri.demo', plan: 'Enterprise', createdAt: '2026-03-14', users: 3, projects: 4, leadsThisMonth: 2480, aiMinutesThisMonth: 6420, health: 'healthy', languages: ['Hindi', 'English', 'Marathi'] },
  { id: 'b2', name: 'Konkan Realty Partners', city: 'Thane', status: 'active', legalName: 'Konkan Realty Partners LLP', ownerName: 'Aditya Sawant', ownerEmail: 'aditya@konkan.demo', plan: 'Growth', createdAt: '2026-05-02', users: 5, projects: 3, leadsThisMonth: 1310, aiMinutesThisMonth: 3110, health: 'attention', healthNote: 'WhatsApp template rejected (simulated)', languages: ['Marathi', 'English'] },
  { id: 'b3', name: 'Sabarmati Homes', city: 'Ahmedabad', status: 'suspended', legalName: 'Sabarmati Homes Pvt. Ltd.', ownerName: 'Hetal Shah', ownerEmail: 'hetal@sabarmati.demo', plan: 'Standard', createdAt: '2026-06-21', users: 5, projects: 2, leadsThisMonth: 0, aiMinutesThisMonth: 0, health: 'blocked', healthNote: 'Suspended by Super Admin on 2 Dec', leadsWaiting: 12, languages: ['Gujarati', 'Hindi'] },
  { id: 'b4', name: 'Deccan Heights Realty', city: 'Pune', status: 'active', legalName: 'Deccan Heights Realty Pvt. Ltd.', ownerName: 'Rahul Kulkarni', ownerEmail: 'rahul@deccan.demo', plan: 'Growth', createdAt: '2026-08-09', users: 6, projects: 5, leadsThisMonth: 1890, aiMinutesThisMonth: 4380, health: 'healthy', languages: ['Marathi', 'Hindi', 'English'] },
  { id: 'b5', name: 'Narmada Estates', city: 'Vadodara', status: 'active', legalName: 'Narmada Estates LLP', ownerName: 'Pooja Trivedi', ownerEmail: 'pooja@narmada.demo', plan: 'Standard', createdAt: '2026-10-30', users: 4, projects: 1, leadsThisMonth: 420, aiMinutesThisMonth: 760, health: 'attention', healthNote: 'No AI agent configured yet', languages: ['Gujarati', 'English'] },
];

export const users: User[] = [
  { id: 'u0', name: 'Platform Owner', email: 'owner@fms.demo', role: 'super_admin', businessId: null, status: 'active', mfaEnabled: true, lastActive: 'Now' },
  { id: 'u1', name: 'Kavya Rao', email: 'kavya@sahyadri.demo', role: 'business_admin', businessId: 'b1', status: 'active', mfaEnabled: true, lastActive: '5 min ago' },
  { id: 'u2', name: 'Siddharth Pawar', email: 'siddharth@sahyadri.demo', role: 'sales_executive', businessId: 'b1', status: 'active', mfaEnabled: false, lastActive: '1 h ago' },
  { id: 'u3', name: 'Neha Gupta', email: 'neha@sahyadri.demo', role: 'sales_executive', businessId: 'b1', status: 'active', mfaEnabled: true, lastActive: 'Yesterday' },
  { id: 'u4', name: 'Aditya Sawant', email: 'aditya@konkan.demo', role: 'business_admin', businessId: 'b2', status: 'active', mfaEnabled: true, lastActive: '2 h ago' },
  { id: 'u5', name: 'Manasi Patil', email: 'manasi@konkan.demo', role: 'sales_manager', businessId: 'b2', status: 'invited', mfaEnabled: false, lastActive: '—' },
  { id: 'u6', name: 'Hetal Shah', email: 'hetal@sabarmati.demo', role: 'business_admin', businessId: 'b3', status: 'active', mfaEnabled: true, lastActive: '9 days ago' },
  { id: 'u7', name: 'Rahul Kulkarni', email: 'rahul@deccan.demo', role: 'business_admin', businessId: 'b4', status: 'active', mfaEnabled: true, lastActive: '30 min ago' },
  { id: 'u8', name: 'Pooja Trivedi', email: 'pooja@narmada.demo', role: 'business_admin', businessId: 'b5', status: 'active', mfaEnabled: false, lastActive: '3 h ago' },
];

export const platformStats: PlatformStats = {
  activeBusinesses: 4, suspendedBusinesses: 1, users: 23, leadsThisMonth: 6100, leadsDeltaPct: 9,
  aiMinutes: 14670, aiMinutesQuota: 25000, uptimePct: 99.94,
  leadsTrend: [
    { month: 'Jul', leads: 2900, qualified: 1020 }, { month: 'Aug', leads: 3650, qualified: 1310 },
    { month: 'Sep', leads: 4210, qualified: 1590 }, { month: 'Oct', leads: 4980, qualified: 1880 },
    { month: 'Nov', leads: 5600, qualified: 2190 }, { month: 'Dec', leads: 6100, qualified: 2470 },
  ],
};

export const auditEvents: AuditEvent[] = [
  { id: 'ev1', at: '11 Dec, 09:42', actor: 'Platform Owner', action: 'Signed in (MFA)', target: 'Platform', severity: 'info' },
  { id: 'ev2', at: '11 Dec, 08:15', actor: 'System', action: 'WhatsApp template rejected (simulated)', target: 'Konkan Realty Partners', severity: 'warning' },
  { id: 'ev3', at: '10 Dec, 18:03', actor: 'Kavya Rao', action: 'Invited user', target: 'Neha Gupta', severity: 'info' },
  { id: 'ev4', at: '10 Dec, 12:30', actor: 'Platform Owner', action: 'Changed plan to Growth', target: 'Deccan Heights Realty', severity: 'info' },
  { id: 'ev5', at: '2 Dec, 16:20', actor: 'Platform Owner', action: 'Suspended business', target: 'Sabarmati Homes', severity: 'critical' },
  { id: 'ev6', at: '1 Dec, 10:05', actor: 'System', action: '5 failed sign-in attempts', target: 'hetal@sabarmati.demo', severity: 'warning' },
];

/** All integrations are simulated in this prototype: no keys are stored and nothing is sent. */
export const integrations: Integration[] = [
  { id: 'i1', name: 'WhatsApp Business', category: 'Messaging', status: 'simulated', keyHint: '••••••••4f2a', lastSync: '2 min ago', description: 'Templates, broadcasts and two-way chat' },
  { id: 'i2', name: 'Cloud telephony', category: 'Telephony', status: 'simulated', keyHint: '••••••••91c0', lastSync: '1 min ago', description: 'Outbound AI calls and call recording' },
  { id: 'i3', name: 'Meta lead ads', category: 'Lead source', status: 'simulated', keyHint: '••••••••7b1e', lastSync: '12 min ago', description: 'Facebook and Instagram lead forms' },
  { id: 'i4', name: 'Property portals', category: 'Lead source', status: 'simulated', keyHint: '••••••••0d33', lastSync: '25 min ago', description: '99acres, MagicBricks, Housing.com enquiries' },
  { id: 'i5', name: 'Speech & language AI', category: 'AI', status: 'simulated', keyHint: '••••••••c8e9', lastSync: 'Live', description: 'Hindi, English, Marathi, Gujarati voice agent' },
  { id: 'i6', name: 'Payment gateway', category: 'Payments', status: 'not_configured', description: 'Token amounts and booking payments' },
];

export const platformSettings: PlatformSettings = {
  platformName: 'FMS — Funnel Management System', supportEmail: 'support@fms.demo', defaultLanguage: 'English',
  dataRetentionDays: 730, enforceMfa: true, allowWhatsApp: true, sessionTimeoutMinutes: 30,
};

const DETAIL: Record<string, Omit<ProjectDetail, keyof (typeof projects)[number]>> = {
  p1: { status: 'selling', reraId: 'P52000012345 (demo)', developerNote: 'Flagship project; two towers ready for possession Dec 2028.', amenities: ['Clubhouse', 'Pool', 'Kids’ play area', 'Jogging track', 'EV charging'], towers: [{ id: 't1', name: 'Tower A', floors: 24, unitsPerFloor: 6 }, { id: 't2', name: 'Tower B', floors: 22, unitsPerFloor: 6 }], unitTypes: [{ id: 'ut1', configuration: '2 BHK', carpetSqft: 742, price: 8_400_000, total: 140, available: 46 }, { id: 'ut2', configuration: '3 BHK', carpetSqft: 1086, price: 12_400_000, total: 136, available: 58 }], leads: 1240, siteVisits: 162, bookings: 24, hue: 164 },
  p2: { status: 'selling', reraId: 'P52000023456 (demo)', developerNote: 'Sea-facing premium units near the station.', amenities: ['Sky lounge', 'Gym', 'Pool', 'Concierge'], towers: [{ id: 't3', name: 'Crest', floors: 30, unitsPerFloor: 4 }], unitTypes: [{ id: 'ut3', configuration: '2 BHK', carpetSqft: 810, price: 13_000_000, total: 60, available: 21 }, { id: 'ut4', configuration: '3 BHK', carpetSqft: 1240, price: 19_500_000, total: 60, available: 33 }], leads: 680, siteVisits: 71, bookings: 9, hue: 210 },
  p3: { status: 'pre_launch', reraId: 'Applied (demo)', developerNote: 'Affordable homes near the new airport corridor.', amenities: ['Garden', 'Gym', 'Community hall'], towers: [{ id: 't4', name: 'Wing 1', floors: 14, unitsPerFloor: 8 }, { id: 't5', name: 'Wing 2', floors: 14, unitsPerFloor: 8 }], unitTypes: [{ id: 'ut5', configuration: '1 BHK', carpetSqft: 420, price: 4_500_000, total: 112, available: 112 }, { id: 'ut6', configuration: '2 BHK', carpetSqft: 690, price: 7_200_000, total: 112, available: 112 }], leads: 410, siteVisits: 38, bookings: 0, hue: 120 },
  p4: { status: 'paused', reraId: 'P52000034567 (demo)', developerNote: 'Sales paused while the website is regenerated.', amenities: ['Garden', 'Security', 'Parking'], towers: [{ id: 't6', name: 'Skyline', floors: 18, unitsPerFloor: 6 }], unitTypes: [{ id: 'ut7', configuration: '1 BHK', carpetSqft: 395, price: 3_800_000, total: 54, available: 20 }, { id: 'ut8', configuration: '2 BHK', carpetSqft: 640, price: 6_800_000, total: 54, available: 31 }], leads: 150, siteVisits: 13, bookings: 5, hue: 28 },
};
/** Resale: homes, plots and shops sold by their current owners. Fictional, like everything here. */
const RESALE: ProjectDetail[] = ([
  ['r1', '2 BHK resale, Sai Heights', 'Sector 12, Kharghar', '410210', '2 BHK', 690, 8_200_000, 'selling', 'Sai Heights', '7', 'vacant', 'Mahesh Patil', '+919800000101', 'Flat 704. Keys with the watchman.', 14, 26],
  ['r2', 'Shop resale, Palm Arcade', 'Seawoods', '400706', 'Shop', 180, 6_500_000, 'selling', 'Palm Arcade', 'Ground', 'rented', 'Farida Shaikh', '+919800000102', 'Tenant until March. Call after 5 PM.', 6, 210],
  ['r3', 'Plot resale, Ulwe', 'Sector 8, Ulwe', '410206', 'Plot', 2400, 11_000_000, 'sold_out', '', '', 'vacant', 'Joseph Dsouza', '+919800000103', '', 9, 120],
] as const).map(([id, name, locality, pincode, configuration, area, price, status, building, floor, condition, owner, phone, note, count, hue]) => ({
  id, businessId: 'b1', kind: 'resale', name, locality, city: 'Navi Mumbai', pincode, configurations: [configuration], carpetSqft: [area, area], startingPrice: price,
  possession: '', websiteStatus: 'draft', status, reraId: '', developerNote: '', amenities: [], towers: [],
  unitTypes: [{ id: `${id}-home`, configuration, carpetSqft: area, price, total: 1, available: status === 'sold_out' ? 0 : 1 }],
  leads: count, siteVisits: 2, bookings: status === 'sold_out' ? 1 : 0, hue, resale: { building, floor, condition, owner: { name: owner, phone, note } },
}));
export const projectDetails: ProjectDetail[] = [...projects.map((p) => ({ ...p, ...DETAIL[p.id] })), ...RESALE];

/** Demo sign-in accounts — shown on the login screen; fictional, no real credentials. */
export const DEMO_PASSWORD = 'demo1234';
export const DEMO_MFA_CODE = '246810';
export const DEMO_RECOVERY_CODES = ['FMS-7Q2K-91XD', 'FMS-H4PZ-0LMA', 'FMS-W8RT-5CNE'];

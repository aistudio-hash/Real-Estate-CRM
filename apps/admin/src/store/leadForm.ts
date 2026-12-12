import { create } from 'zustand';
import type { Lead } from '@/data/types';

/** One add/edit-lead sheet for the whole app, opened from any page (rendered once in AppShell). */
interface LeadFormState {
  open: boolean;
  lead: Lead | null;
  openCreate: () => void;
  openEdit: (lead: Lead) => void;
  close: () => void;
}
export const useLeadForm = create<LeadFormState>((set) => ({
  open: false, lead: null,
  openCreate: () => set({ open: true, lead: null }),
  openEdit: (lead) => set({ open: true, lead }),
  close: () => set({ open: false }),
}));

import type { FunnelStage, QualificationStatus } from './types';

/** Order and user-facing labels. Plain-language labels map 1:1 to the brief's stage names. */
export const STAGES: { id: FunnelStage; label: string; formal: string }[] = [
  { id: 'acquisition', label: 'New', formal: 'Acquisition' },
  { id: 'awareness', label: 'Contacted', formal: 'Awareness' },
  { id: 'qualification', label: 'Qualifying', formal: 'Qualification' },
  { id: 'sales_conversation', label: 'In discussion', formal: 'Sales conversation' },
  { id: 'site_visit', label: 'Site visit', formal: 'Site visit' },
  { id: 'negotiation', label: 'Negotiation', formal: 'Negotiation' },
  { id: 'booking', label: 'Booked', formal: 'Booking' },
];

export const QUALIFICATION_LABEL: Record<QualificationStatus, string> = {
  new: 'New', in_progress: 'In progress', qualified: 'Qualified', not_qualified: 'Not a fit',
};
/** What the history and the confirmation say when a person marks a lead. */
export const markTitle = (q: QualificationStatus) => (q === 'in_progress' ? 'Back to in progress' : `Marked ${QUALIFICATION_LABEL[q]}`);

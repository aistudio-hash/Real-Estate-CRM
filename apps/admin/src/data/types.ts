import type { OnboardingAnswers } from '@fms/shared/onboarding';
import type { ID } from '@fms/shared/types';
export * from '@fms/shared/types';

/** One client's onboarding form, as the Super Admin sees it. The code opens the client's own form. */
export interface OnboardingForm {
  id: ID; code: string; answers: OnboardingAnswers; sentAt: string | null; businessId: ID | null; approved: boolean; updatedAt: string;
}

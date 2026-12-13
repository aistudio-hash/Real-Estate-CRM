import type { AICall } from '@/data/types';

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
export const OUTCOME_TONE: Record<AICall['status'], 'success' | 'neutral' | 'warning' | 'error' | 'ai'> = { live: 'ai', completed: 'success', no_answer: 'warning', failed: 'error' };

import type { PerformanceReport, ReportRepository, StaffCallRow } from '../repositories';
import type { ReportData } from '../types';
import { query, type ApiFetch } from './client';

/** Reports on real data, counted by the server; booking value and first-reply time stay empty until they are known. */
export const createApiReports = (api: ApiFetch): ReportRepository => ({
  get: (range) => api<ReportData>(`/reports${query({ range })}`),
  calls: (days) => api<StaffCallRow[]>(`/reports/calls${query({ days: String(days) })}`),
  performance: (days) => api<PerformanceReport>(`/reports/performance${query({ days: String(days) })}`),
});

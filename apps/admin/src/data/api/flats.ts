import type { FlatRepository } from '../repositories';
import type { ApiFetch } from './client';

/** Flats, holds and bookings on real data; the database decides who may do what and that a flat is sold once. */
export function createApiFlats(api: ApiFetch): FlatRepository {
  const id = encodeURIComponent;
  return {
    list: (projectId) => api(`/projects/${id(projectId)}/flats`),
    importList: (projectId, rows) => api(`/projects/${id(projectId)}/flats`, { method: 'POST', body: { rows } }),
    remove: (flatId) => api(`/flats/${id(flatId)}`, { method: 'DELETE' }),
    hold: (flatId, leadId) => api(`/flats/${id(flatId)}/hold`, { method: 'POST', body: { leadId } }),
    release: (flatId) => api(`/flats/${id(flatId)}/hold`, { method: 'DELETE' }),
    book: (flatId, input) => api(`/flats/${id(flatId)}/booking`, { method: 'POST', body: input }),
    cancel: (bookingId, reason) => api(`/flat-bookings/${id(bookingId)}/cancel`, { method: 'POST', body: { reason } }),
    recordPayment: (bookingId, input) => api(`/flat-bookings/${id(bookingId)}/payments`, { method: 'POST', body: input }),
    removePayment: (paymentId) => api(`/flat-payments/${id(paymentId)}`, { method: 'DELETE' }),
    setDocument: (bookingId, document, received) => api(`/flat-bookings/${id(bookingId)}/documents`, { method: 'PUT', body: { document, received } }),
    setDue: (instalmentId, dueOn, all) => api(`/flat-instalments/${id(instalmentId)}/due`, { method: 'PUT', body: { dueOn, all } }),
  };
}

import type { ClientMessaging } from '@fms/shared/messaging';
import type { MessagingRepository } from '../repositories';
import type { ApiFetch } from './client';

/** A client's WhatsApp and e-mail accounts on real data. The server never sends a key back. */
export const createApiMessaging = (api: ApiFetch): MessagingRepository => {
  const at = (id: string) => `/platform/businesses/${id}/messaging`;
  return {
    get: (id) => api<ClientMessaging>(at(id)),
    connectWhatsapp: (id, body) => api<{ replyPath: string | null }>(`${at(id)}/whatsapp`, { method: 'PUT', body }),
    newReplyAddress: (id) => api<{ replyPath: string }>(`${at(id)}/reply-address`, { method: 'POST' }),
    connectEmail: async (id, body) => { await api(`${at(id)}/email`, { method: 'PUT', body }); },
    disconnect: async (id, channel) => { await api(`${at(id)}/${channel}`, { method: 'DELETE' }); },
    saveTestContacts: async (id, body) => { await api(`${at(id)}/test-contacts`, { method: 'PUT', body }); },
    sendTest: async (id, body) => { await api(`${at(id)}/tests`, { method: 'POST', body }); },
  };
};

import type { Context } from 'hono';
import { z } from 'zod';
import { connectionTestSchema, emailConnectSchema, testContactsSchema, whatsappConnectSchema, type ClientMessaging } from '@fms/shared/messaging';
import type { AppEnv } from '../app';
import { run } from '../billing/controller';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { idParam } from '../leads/controller';
import { parse } from '../platform/controller';

type C = Context<AppEnv>;
type Hook = { hookId: string; secret: string } | null;
/** This whole address goes into the panel's webhook setting. Only its hash is kept, so nobody can ask for it again. */
const address = (h: Hook) => ({ replyPath: h && `/api/v1/hooks/whatsapp/${h.hookId}/${h.secret}` });

/** A client's WhatsApp and e-mail accounts. The database checks who may and never gives a key back (20270102000300_connect_messages.sql). */
export const messagingController = {
  get: async (c: C) => ok(c, await run<ClientMessaging>(c, 'client_messaging', { p_business: idParam(c) })),
  connectWhatsapp: async (c: C) => {
    const i = await parse(c, whatsappConnectSchema);
    return ok(c, address(await run<Hook>(c, 'connect_client_whatsapp', { p_business: idParam(c), p_token: i.token, p_api_url: i.apiUrl, p_phone_number_id: i.phoneNumberId, p_language: i.language })));
  },
  replyAddress: async (c: C) => ok(c, address(await run<Hook>(c, 'new_reply_address', { p_business: idParam(c) })), 201),
  connectEmail: async (c: C) => {
    const i = await parse(c, emailConnectSchema);
    return ok(c, await run(c, 'connect_client_email', { p_business: idParam(c), p_key: i.key, p_from: i.from, p_reply_to: i.replyTo }));
  },
  disconnect: async (c: C) => {
    const channel = z.enum(['whatsapp', 'email']).safeParse(c.req.param('channel'));
    if (!channel.success) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    return ok(c, await run(c, 'disconnect_client_channel', { p_business: idParam(c), p_channel: channel.data }));
  },
  saveTestContacts: async (c: C) => {
    const i = await parse(c, testContactsSchema);
    return ok(c, await run(c, 'save_test_contacts', { p_business: idParam(c), p_numbers: i.numbers, p_emails: i.emails }));
  },
  test: async (c: C) => {
    const i = await parse(c, connectionTestSchema);
    return ok(c, await run(c, 'send_connection_test', { p_business: idParam(c), p_channel: i.channel, p_to: i.to }), 201);
  },
};

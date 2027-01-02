import { expect, it } from 'vitest';
import { emailConnectSchema, numbersOf, testContactsSchema, whatsappConnectSchema } from './messaging';

it('reads test numbers as people type them', () => {
  expect(numbersOf('98765 43210, +91 98765-43210\n09812345678')).toEqual(['+919876543210', '+919812345678']);
  expect(testContactsSchema.safeParse({ numbers: numbersOf('12345'), emails: [] }).success).toBe(false);
});
it('refuses half a sender, a wrong key and an unsafe address', () => {
  const from = (v: string) => emailConnectSchema.safeParse({ key: 're_0123456789', from: v, replyTo: '' }).success;
  expect([from('Homes <a@b.com>'), from('a@b.com'), from('Homes <a@b.com'), from('Homes')]).toEqual([true, true, false, false]);
  expect(whatsappConnectSchema.safeParse({ token: 'tok_0123456789', apiUrl: 'http://x.example', phoneNumberId: '1', language: 'en' }).success).toBe(false);
});

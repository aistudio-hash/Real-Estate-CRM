import { describe, expect, it } from 'vitest';
import { fromGoogleAds } from '../src/capture/google';

describe('Google Ads lead form', () => {
  it('reads the key, name, phone and e-mail from Google\'s columns', () => {
    expect(fromGoogleAds({ google_key: 'k1', is_test: false, user_column_data: [
      { column_id: 'FIRST_NAME', string_value: 'Ravi' }, { column_id: 'LAST_NAME', string_value: 'Kumar' },
      { column_id: 'PHONE_NUMBER', string_value: '+91 98123 45678' }, { column_id: 'EMAIL', string_value: 'ravi@example.com' }] }))
      .toEqual({ secret: 'k1', test: false, payload: { name: 'Ravi Kumar', phone: '+91 98123 45678', email: 'ravi@example.com' } });
    expect(fromGoogleAds({ google_key: 'k1', is_test: true, user_column_data: [{ column_id: 'FULL_NAME', string_value: 'Asha Rao' }] }))
      .toEqual({ secret: 'k1', test: true, payload: { name: 'Asha Rao', phone: undefined, email: undefined } });
  });
  it('leaves anything that is not Google\'s format alone', () => {
    expect(fromGoogleAds({ name: 'Ravi', phone: '9812345678' })).toBeNull();
    expect(fromGoogleAds({ google_key: '', user_column_data: [] })).toBeNull();
    expect(fromGoogleAds(null)).toBeNull();
  });
});

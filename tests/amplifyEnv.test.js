const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { collectAmplifyEnv, serializeAmplifyEnv } = require('../lib/amplifyEnv');

const validEnv = {
  MONGODB_URI: 'mongodb+srv://example.mongodb.net/',
  SESSION_SECRET: 'a-very-long-session-secret-value-32',
  AUTH_EMAIL: 'admin@example.com',
  AUTH_PASSWORD: '@ExamplePass1',
  MONGODB_DB_NAME: 'installment_manager_v2'
};

describe('collectAmplifyEnv', () => {
  it('keeps required hosting values and forces production port 3000', () => {
    const values = collectAmplifyEnv(validEnv);
    assert.equal(values.NODE_ENV, 'production');
    assert.equal(values.PORT, '3000');
    assert.equal(values.MONGODB_URI, validEnv.MONGODB_URI);
    assert.equal(values.AUTH_PASSWORD, validEnv.AUTH_PASSWORD);
  });

  it('rejects missing secrets', () => {
    assert.throws(
      () => collectAmplifyEnv({ ...validEnv, SESSION_SECRET: '' }),
      /SESSION_SECRET/
    );
  });

  it('rejects a short session secret', () => {
    assert.throws(
      () => collectAmplifyEnv({ ...validEnv, SESSION_SECRET: 'too-short' }),
      /at least 32 characters/
    );
  });
});

describe('serializeAmplifyEnv', () => {
  it('quotes values so special characters stay intact', () => {
    const text = serializeAmplifyEnv({ AUTH_PASSWORD: 'a"b\\c' });
    assert.equal(text, 'AUTH_PASSWORD="a\\"b\\\\c"\n');
  });
});

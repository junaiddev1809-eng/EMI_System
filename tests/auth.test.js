const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeEmail,
  validateLoginInput,
  hashPassword,
  verifyPassword,
  signSession,
  verifySession
} = require('../lib/auth');

describe('validateLoginInput', () => {
  it('normalizes email and accepts a password', () => {
    const result = validateLoginInput({
      email: '  Junaid.Dev.1809@Gmail.com ',
      password: 'secret-pass'
    });
    assert.equal(result.error, undefined);
    assert.equal(result.values.email, 'junaid.dev.1809@gmail.com');
  });

  it('rejects missing credentials', () => {
    assert.equal(validateLoginInput({ email: '', password: '' }).error, 'Email and password are required');
  });
});

describe('password hashing', () => {
  it('verifies the original password and rejects a wrong one', async () => {
    const hash = await hashPassword('@ExamplePass1');
    assert.equal(hash.includes('@ExamplePass1'), false);
    assert.equal(await verifyPassword('@ExamplePass1', hash), true);
    assert.equal(await verifyPassword('wrong-pass', hash), false);
  });
});

describe('session tokens', () => {
  const secret = 'test-session-secret-value-32chars!!';

  it('signs and verifies a session', () => {
    const token = signSession('Junaid.Dev.1809@Gmail.com', secret);
    const session = verifySession(token, secret);
    assert.equal(session.email, 'junaid.dev.1809@gmail.com');
  });

  it('rejects a tampered or expired token', () => {
    const token = signSession('user@example.com', secret);
    assert.equal(verifySession(`${token}x`, secret), null);
    assert.equal(verifySession(token, 'another-secret-value-that-is-long'), null);

    const expired = signSession('user@example.com', secret, -1000);
    assert.equal(verifySession(expired, secret), null);
  });
});

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    assert.equal(normalizeEmail('  Admin@Shop.com '), 'admin@shop.com');
  });
});

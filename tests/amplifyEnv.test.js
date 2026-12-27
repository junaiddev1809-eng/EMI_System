const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  collectAmplifyEnv,
  serializeAmplifyEnv,
  applyAmplifyRuntimeEnv,
  resolveListenPort
} = require('../lib/amplifyEnv');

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

  it('normalizes a quoted MongoDB URI', () => {
    const values = collectAmplifyEnv({
      ...validEnv,
      MONGODB_URI: `"${validEnv.MONGODB_URI}"`
    });
    assert.equal(values.MONGODB_URI, validEnv.MONGODB_URI);
  });
});

describe('serializeAmplifyEnv', () => {
  it('quotes values so special characters stay intact', () => {
    const text = serializeAmplifyEnv({ AUTH_PASSWORD: 'a"b\\c' });
    assert.equal(text, 'AUTH_PASSWORD="a\\"b\\\\c"\n');
  });
});

describe('applyAmplifyRuntimeEnv', () => {
  it('loads hosting secrets from the non-hidden runtime file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amplify-env-'));
    const values = collectAmplifyEnv(validEnv);
    fs.writeFileSync(path.join(dir, 'amplify-runtime.json'), JSON.stringify(values));

    const env = { PORT: '8080' };
    assert.equal(applyAmplifyRuntimeEnv(dir, env), true);
    assert.equal(env.MONGODB_URI, validEnv.MONGODB_URI);
    assert.equal(env.SESSION_SECRET, validEnv.SESSION_SECRET);
    assert.equal(env.PORT, '3000');
    assert.equal(env.AMPLIFY_RUNTIME, '1');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('leaves local env unchanged when the runtime file is absent', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amplify-env-'));
    const env = { PORT: '3001' };
    assert.equal(applyAmplifyRuntimeEnv(dir, env), false);
    assert.equal(env.PORT, '3001');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('resolveListenPort', () => {
  it('forces Amplify hosting onto port 3000', () => {
    assert.equal(resolveListenPort({ AMPLIFY_RUNTIME: '1', PORT: '8080' }), 3000);
    assert.equal(resolveListenPort({ NODE_ENV: 'production', PORT: '8080' }), 3000);
  });

  it('keeps the local development port', () => {
    assert.equal(resolveListenPort({ PORT: '3001' }), 3001);
  });
});

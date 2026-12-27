const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeStartupError, healthPayload } = require('../lib/startup');

describe('sanitizeStartupError', () => {
  it('hides MongoDB connection strings', () => {
    const message = sanitizeStartupError({
      message: 'connect failed mongodb+srv://user:secret@cluster.mongodb.net/app'
    });
    assert.equal(message.includes('secret'), false);
    assert.match(message, /\[redacted\]/);
  });
});

describe('healthPayload', () => {
  it('reports a connected database', () => {
    const payload = healthPayload({ databaseReady: true, startupError: '' });
    assert.equal(payload.status, 'OK');
    assert.equal(payload.database, 'connected');
    assert.equal(payload.error, undefined);
  });

  it('reports startup failure without marking the app healthy', () => {
    const payload = healthPayload({
      databaseReady: false,
      startupError: 'Server selection timed out'
    });
    assert.equal(payload.status, 'UNAVAILABLE');
    assert.equal(payload.database, 'unavailable');
    assert.equal(payload.error, 'Server selection timed out');
  });
});

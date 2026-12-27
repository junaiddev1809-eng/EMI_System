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

  it('keeps MongoDB scheme names visible in validation errors', () => {
    const message = sanitizeStartupError({
      message: 'Invalid scheme, expected connection string to start with "mongodb://" or "mongodb+srv://"'
    });
    assert.match(message, /mongodb:\/\//);
    assert.match(message, /mongodb\+srv:\/\//);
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

  it('includes a safe Atlas probe when the database is unavailable', () => {
    const payload = healthPayload({
      databaseReady: false,
      startupError: 'This socket has been ended by the other party',
      atlas: { dns: 'ok', tls: 'ok', protocol: 'TLSv1.3' }
    });
    assert.equal(payload.atlas.dns, 'ok');
    assert.equal(payload.atlas.tls, 'ok');
  });

  it('includes an error code without exposing credentials', () => {
    const message = sanitizeStartupError({
      code: 'ECONNRESET',
      message: 'connect failed mongodb+srv://user:secret@cluster.mongodb.net/app'
    });
    assert.match(message, /ECONNRESET/);
    assert.equal(message.includes('secret'), false);
  });

  it('keeps Atlas topology server errors visible', () => {
    const servers = new Map([
      ['shard-00.example.mongodb.net:27017', {
        type: 'Unknown',
        error: { message: 'connection timed out' }
      }]
    ]);
    const message = sanitizeStartupError({
      message: 'Could not connect to any servers in your MongoDB Atlas cluster.',
      reason: { servers }
    });
    assert.match(message, /connection timed out/);
    assert.match(message, /shard-00\.example\.mongodb\.net:27017/);
  });
});

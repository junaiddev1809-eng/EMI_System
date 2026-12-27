const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMongoUri, assertMongoUri } = require('../lib/mongoUri');

describe('normalizeMongoUri', () => {
  it('removes wrapping quotes and an accidental key prefix', () => {
    assert.equal(
      normalizeMongoUri('"mongodb+srv://cluster.mongodb.net/"'),
      'mongodb+srv://cluster.mongodb.net/'
    );
    assert.equal(
      normalizeMongoUri('MONGODB_URI=mongodb://127.0.0.1:27017'),
      'mongodb://127.0.0.1:27017'
    );
  });
});

describe('assertMongoUri', () => {
  it('accepts Atlas and local MongoDB URIs', () => {
    assert.equal(
      assertMongoUri('mongodb+srv://cluster.mongodb.net/'),
      'mongodb+srv://cluster.mongodb.net/'
    );
  });

  it('rejects values that are not MongoDB connection strings', () => {
    assert.throws(() => assertMongoUri('cluster.mongodb.net'), /mongodb:\/\//);
    assert.throws(() => assertMongoUri(''), /mongodb:\/\//);
  });
});

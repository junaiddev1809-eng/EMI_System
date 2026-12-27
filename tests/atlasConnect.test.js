const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseAtlasSrvUri,
  parseAtlasTxt,
  assembleStandardAtlasUri
} = require('../lib/atlasDns');
const { isAtlasUri, atlasConnectOptions } = require('../lib/atlasConnect');

describe('atlasConnectOptions', () => {
  it('forces TLS and IPv4 for Atlas URIs', () => {
    const options = atlasConnectOptions(
      'mongodb+srv://cluster0.example.mongodb.net/',
      'installment_manager_v2'
    );
    assert.equal(options.tls, true);
    assert.equal(options.family, 4);
    assert.equal(options.autoSelectFamily, false);
    assert.equal(options.dbName, 'installment_manager_v2');
  });

  it('can drop forced IPv4 socket options for a fallback attempt', () => {
    const options = atlasConnectOptions(
      'mongodb+srv://cluster0.example.mongodb.net/',
      'installment_manager_v2',
      { family: undefined, autoSelectFamily: undefined }
    );
    assert.equal(options.family, undefined);
    assert.equal(options.autoSelectFamily, undefined);
    assert.equal(options.tls, true);
  });

  it('does not force TLS for a local MongoDB URI', () => {
    const options = atlasConnectOptions('mongodb://127.0.0.1:27017', 'installment_manager_v2');
    assert.equal(options.tls, undefined);
  });
});

describe('isAtlasUri', () => {
  it('detects Atlas hosts', () => {
    assert.equal(isAtlasUri('mongodb+srv://cluster0.example.mongodb.net/'), true);
    assert.equal(isAtlasUri('mongodb://127.0.0.1:27017'), false);
  });
});

describe('assembleStandardAtlasUri', () => {
  it('builds a TLS replica-set URI and encodes credentials', () => {
    const parsed = parseAtlasSrvUri(
      'mongodb+srv://user:p%40ss@cluster0.example.mongodb.net/installment_manager_v2'
    );
    const uri = assembleStandardAtlasUri({
      username: parsed.username,
      password: parsed.password,
      hosts: [
        { name: 'shard-00.example.mongodb.net', port: 27017 },
        { name: 'shard-01.example.mongodb.net', port: 27017 }
      ],
      database: parsed.database,
      replicaSet: 'atlas-demo-shard-0',
      authSource: 'admin'
    });

    assert.equal(uri.startsWith('mongodb://'), true);
    assert.equal(uri.includes('p%40ss'), true);
    assert.equal(uri.includes('p@ss'), false);
    assert.match(uri, /tls=true/);
    assert.match(uri, /replicaSet=atlas-demo-shard-0/);
    assert.match(uri, /shard-00\.example\.mongodb\.net:27017/);
  });

  it('reads replica set details from an Atlas TXT record', () => {
    const txt = parseAtlasTxt([['authSource=admin&replicaSet=atlas-demo-shard-0']]);
    assert.equal(txt.get('replicaSet'), 'atlas-demo-shard-0');
    assert.equal(txt.get('authSource'), 'admin');
  });
});

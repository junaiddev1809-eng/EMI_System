const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  isObjectIdHex,
  clientIdCandidates,
  loadClient,
  saveLoadedClient,
  deleteClient,
  reviveImportedClient
} = require('../lib/clientLookup');

describe('clientIdCandidates', () => {
  it('accepts both string and ObjectId forms of the same hex id', () => {
    const id = '64b7f0c2a1b2c3d4e5f60789';
    const candidates = clientIdCandidates(id);
    assert.equal(candidates[0], id);
    assert.equal(String(candidates[1]), id);
    assert.equal(isObjectIdHex(id), true);
  });

  it('rejects values that are not 24-character hex ids', () => {
    assert.equal(isObjectIdHex('not-an-id'), false);
    assert.deepEqual(clientIdCandidates(''), []);
  });
});

describe('reviveImportedClient', () => {
  it('turns exported string ids back into ObjectIds', () => {
    const revived = reviveImportedClient({
      _id: '64b7f0c2a1b2c3d4e5f60789',
      customer: 'Test'
    });
    assert.equal(revived._id instanceof mongoose.Types.ObjectId, true);
    assert.equal(String(revived._id), '64b7f0c2a1b2c3d4e5f60789');
  });
});

describe('legacy string client ids', () => {
  const schema = new mongoose.Schema({
    customer: String,
    schedule: [{ installment: Number, paid: Boolean }]
  }, { timestamps: true, strict: false });
  let TempClient;

  before(async () => {
    await mongoose.connect('mongodb://127.0.0.1:27017', {
      dbName: 'installment_manager_v2_idtest',
      serverSelectionTimeoutMS: 5000
    });
    TempClient = mongoose.models.ClientIdLookupTest
      || mongoose.model('ClientIdLookupTest', schema, 'clients');
    await TempClient.collection.deleteMany({});
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  it('loads, updates, and deletes records whose _id was stored as a string', async () => {
    const stringId = '64b7f0c2a1b2c3d4e5f60789';
    await TempClient.collection.insertOne({
      _id: stringId,
      customer: 'Legacy',
      schedule: [{ installment: 1, paid: false }]
    });

    const missedByMongoose = await TempClient.findById(stringId);
    assert.equal(missedByMongoose, null);

    const loaded = await loadClient(TempClient, stringId);
    assert.equal(loaded.client.customer, 'Legacy');

    loaded.client.schedule[0].paid = true;
    const saved = await saveLoadedClient(TempClient, loaded);
    assert.equal(saved.schedule[0].paid, true);

    const stored = await TempClient.collection.findOne({ _id: stringId });
    assert.equal(stored.schedule[0].paid, true);

    const deleted = await deleteClient(TempClient, stringId);
    assert.equal(deleted.customer, 'Legacy');
    assert.equal(await TempClient.collection.countDocuments(), 0);
  });
});

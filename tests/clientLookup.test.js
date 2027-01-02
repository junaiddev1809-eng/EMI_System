const { describe, it } = require('node:test');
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

function sameStoredId(left, right) {
  const leftIsObjectId = left instanceof mongoose.Types.ObjectId;
  const rightIsObjectId = right instanceof mongoose.Types.ObjectId;
  if (leftIsObjectId !== rightIsObjectId) return false;
  return String(left) === String(right);
}

function matchesIdQuery(storedId, queryId) {
  if (queryId && Array.isArray(queryId.$in)) {
    return queryId.$in.some((candidate) => sameStoredId(storedId, candidate));
  }
  return sameStoredId(storedId, queryId);
}

function cloneDocument(doc) {
  return {
    ...doc,
    schedule: Array.isArray(doc.schedule)
      ? doc.schedule.map((row) => ({ ...row }))
      : doc.schedule
  };
}

function createMemoryClientModel() {
  const documents = [];
  const schema = new mongoose.Schema({
    customer: String,
    schedule: [{ installment: Number, paid: Boolean }]
  }, { timestamps: true, strict: false });
  const Model = mongoose.models.ClientIdLookupTest
    || mongoose.model('ClientIdLookupTest', schema, 'clients');

  return {
    collection: {
      async insertOne(doc) {
        documents.push(cloneDocument(doc));
      },
      async findOne(query) {
        const match = documents.find((doc) => matchesIdQuery(doc._id, query._id));
        return match ? cloneDocument(match) : null;
      },
      async updateOne(query, update) {
        const doc = documents.find((item) => matchesIdQuery(item._id, query._id));
        if (!doc) return { matchedCount: 0 };
        Object.assign(doc, cloneDocument({ ...doc, ...(update.$set || {}) }));
        return { matchedCount: 1 };
      },
      async deleteOne(query) {
        const index = documents.findIndex((doc) => matchesIdQuery(doc._id, query._id));
        if (index >= 0) documents.splice(index, 1);
        return { deletedCount: index >= 0 ? 1 : 0 };
      },
      async countDocuments() {
        return documents.length;
      }
    },
    hydrate(raw) {
      return Model.hydrate(raw);
    }
  };
}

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
  it('loads, updates, and deletes records whose _id was stored as a string', async () => {
    const ClientModel = createMemoryClientModel();
    const stringId = '64b7f0c2a1b2c3d4e5f60789';
    await ClientModel.collection.insertOne({
      _id: stringId,
      customer: 'Legacy',
      schedule: [{ installment: 1, paid: false }]
    });

    const missedByObjectId = await ClientModel.collection.findOne({
      _id: new mongoose.Types.ObjectId(stringId)
    });
    assert.equal(missedByObjectId, null);

    const loaded = await loadClient(ClientModel, stringId);
    assert.equal(loaded.client.customer, 'Legacy');

    loaded.client.schedule[0].paid = true;
    const saved = await saveLoadedClient(ClientModel, loaded);
    assert.equal(saved.schedule[0].paid, true);

    const stored = await ClientModel.collection.findOne({ _id: stringId });
    assert.equal(stored.schedule[0].paid, true);

    const deleted = await deleteClient(ClientModel, stringId);
    assert.equal(deleted.customer, 'Legacy');
    assert.equal(await ClientModel.collection.countDocuments(), 0);
  });

  it('returns null when the client id is missing', async () => {
    const ClientModel = createMemoryClientModel();
    assert.equal(await loadClient(ClientModel, '64b7f0c2a1b2c3d4e5f60789'), null);
    assert.equal(await deleteClient(ClientModel, '64b7f0c2a1b2c3d4e5f60789'), null);
  });
});

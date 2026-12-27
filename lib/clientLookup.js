const mongoose = require('mongoose');

function isObjectIdHex(value) {
  return /^[a-fA-F0-9]{24}$/.test(String(value || ''));
}

function clientIdCandidates(id) {
  const value = String(id || '').trim();
  if (!value) return [];

  const candidates = [value];
  if (isObjectIdHex(value)) {
    candidates.push(new mongoose.Types.ObjectId(value));
  }
  return candidates;
}

async function findRawClient(ClientModel, id) {
  const candidates = clientIdCandidates(id);
  if (!candidates.length) return null;
  return ClientModel.collection.findOne({ _id: { $in: candidates } });
}

async function loadClient(ClientModel, id) {
  const raw = await findRawClient(ClientModel, id);
  if (!raw) return null;
  return {
    storedId: raw._id,
    client: ClientModel.hydrate(raw)
  };
}

async function saveLoadedClient(ClientModel, loaded) {
  const data = loaded.client.toObject({ depopulate: true });
  delete data._id;
  data.updatedAt = new Date();

  const result = await ClientModel.collection.updateOne(
    { _id: loaded.storedId },
    { $set: data }
  );

  if (!result.matchedCount) {
    return null;
  }

  return ClientModel.hydrate({ ...data, _id: loaded.storedId });
}

async function deleteClient(ClientModel, id) {
  const raw = await findRawClient(ClientModel, id);
  if (!raw) return null;
  await ClientModel.collection.deleteOne({ _id: raw._id });
  return ClientModel.hydrate(raw);
}

function reviveImportedClient(doc) {
  const copy = { ...doc };
  if (typeof copy._id === 'string' && isObjectIdHex(copy._id)) {
    copy._id = new mongoose.Types.ObjectId(copy._id);
  }
  return copy;
}

module.exports = {
  isObjectIdHex,
  clientIdCandidates,
  findRawClient,
  loadClient,
  saveLoadedClient,
  deleteClient,
  reviveImportedClient
};

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');
const { ensureAtlasDns } = require('../lib/atlasDns');
const { reviveImportedClient } = require('../lib/clientLookup');

function latestBackupFile() {
  const backupDir = path.join(__dirname, '..', 'backups');
  if (!fs.existsSync(backupDir)) {
    throw new Error('No backups folder found. Run node scripts/export-local-data.js first.');
  }

  const files = fs.readdirSync(backupDir)
    .filter((name) => name.startsWith('clients-') && name.endsWith('.json'))
    .sort();

  if (!files.length) {
    throw new Error('No backup JSON found. Run node scripts/export-local-data.js first.');
  }

  return path.join(backupDir, files[files.length - 1]);
}

async function importToAtlas() {
  const uri = process.env.ATLAS_MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'installment_manager_v2';

  if (!uri) {
    throw new Error('Set ATLAS_MONGODB_URI in .env before importing.');
  }

  if (!uri.startsWith('mongodb+srv://') && !uri.includes('mongodb.net')) {
    throw new Error('ATLAS_MONGODB_URI does not look like an Atlas connection string.');
  }

  const backupFile = process.argv[2] || latestBackupFile();
  const clients = JSON.parse(fs.readFileSync(backupFile, 'utf8'));

  if (!Array.isArray(clients) || clients.length === 0) {
    throw new Error('Backup file is empty or invalid.');
  }

  await ensureAtlasDns(uri);

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 20000 });
  await client.connect();
  const db = client.db(dbName);
  const collection = db.collection('clients');

  const existing = await collection.countDocuments();
  if (existing > 0 && process.env.ATLAS_IMPORT_REPLACE !== 'yes') {
    await client.close();
    throw new Error(
      `Atlas already has ${existing} clients. Set ATLAS_IMPORT_REPLACE=yes to replace them.`
    );
  }

  if (existing > 0) {
    await collection.deleteMany({});
  }

  const docs = clients.map((doc) => reviveImportedClient(doc));

  const result = await collection.insertMany(docs);
  const imported = await collection.countDocuments();
  await client.close();

  console.log(`Imported ${result.insertedCount} clients from ${backupFile}`);
  console.log(`Atlas now has ${imported} clients in ${dbName}.clients`);
}

importToAtlas().catch((error) => {
  console.error('Import failed:', error.message);
  process.exit(1);
});

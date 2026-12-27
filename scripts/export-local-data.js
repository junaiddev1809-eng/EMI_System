require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

async function exportLocalData() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
  const dbName = process.env.MONGODB_DB_NAME || 'installment_manager_v2';
  const client = new MongoClient(uri);

  await client.connect();
  const db = client.db(dbName);
  const clients = await db.collection('clients').find({}).toArray();
  await client.close();

  const backupDir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.join(backupDir, `clients-${stamp}.json`);
  fs.writeFileSync(filePath, JSON.stringify(clients, null, 2));

  console.log(`Exported ${clients.length} clients to ${filePath}`);
}

exportLocalData().catch((error) => {
  console.error('Export failed:', error.message);
  process.exit(1);
});

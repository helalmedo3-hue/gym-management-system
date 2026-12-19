/* One MongoDB connection for the whole process.
   On Vercel the module is reused between invocations, so the client is cached
   in module scope instead of being opened per request. */

const { MongoClient } = require("mongodb");

let client = null;
let database = null;

async function connect() {
  if (database) return database;

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");

  client = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 });
  await client.connect();
  database = client.db(process.env.MONGODB_DB || "gym");
  await ensureIndexes(database);
  return database;
}

/* Indexes the queries actually use, plus the two rules the database itself
   enforces: one member per phone number, and one check-in per member per day. */
async function ensureIndexes(db) {
  await db.collection("members").createIndex({ phone: 1 }, { unique: true });
  await db.collection("members").createIndex({ fullName: 1 });
  await db.collection("memberships").createIndex({ memberId: 1, startsOn: 1 });
  await db.collection("checkins").createIndex({ memberId: 1, day: 1 }, { unique: true });
  await db.collection("checkins").createIndex({ at: -1 });
  await db.collection("payments").createIndex({ paidOn: -1 });
}

module.exports = { connect };

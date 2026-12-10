const LEGACY_COLLECTION = "predictions";
const CURRENT_COLLECTION = "ai_predictions";
const BATCH_SIZE = 500;

async function migrateLegacyPredictions(db) {
  const collections = await db.listCollections(
    { name: LEGACY_COLLECTION },
    { nameOnly: true }
  ).toArray();
  if (!collections.length) return 0;

  const source = db.collection(LEGACY_COLLECTION);
  const destination = db.collection(CURRENT_COLLECTION);
  const cursor = source.find({}).batchSize(BATCH_SIZE);
  let batch = [];
  let migrated = 0;

  async function flush() {
    if (!batch.length) return;
    const result = await destination.bulkWrite(
      batch.map(document => ({
        updateOne: {
          filter: { _id: document._id },
          update: { $setOnInsert: document },
          upsert: true
        }
      })),
      { ordered: false }
    );
    migrated += result.upsertedCount || 0;
    batch = [];
  }

  for await (const document of cursor) {
    batch.push(document);
    if (batch.length >= BATCH_SIZE) await flush();
  }
  await flush();
  return migrated;
}

module.exports = { migrateLegacyPredictions };

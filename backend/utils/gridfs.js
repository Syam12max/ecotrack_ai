const mongoose = require('mongoose');

function getEvidenceBucket() {
  const database = mongoose.connection.db;
  if (!database) {
    const error = new Error('Database connection is unavailable');
    error.statusCode = 503;
    throw error;
  }
  return new mongoose.mongo.GridFSBucket(database, { bucketName: 'inspectionEvidence' });
}

module.exports = { getEvidenceBucket };

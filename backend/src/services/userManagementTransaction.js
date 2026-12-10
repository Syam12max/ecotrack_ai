const LOCK_COLLECTION = "user_management_locks";
const LOCK_ID = "active_super_admins";

class UserManagementStateError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

class SuperAdminTransactionError extends Error {
  constructor(cause) {
    const unsupported =
      cause?.code === 20 &&
      /transaction numbers are only allowed|transactions?.*(not supported|replica set)|replica set.*transaction/i.test(
        cause.message || ""
      );
    super(unsupported
      ? "This MongoDB deployment does not support transactions required to safely update a Super Admin account."
      : "The Super Admin update transaction could not be completed safely. Retry after checking the account state.");
    this.status = 503;
    this.cause = cause;
    this.unsupported = unsupported;
  }
}

async function initializeUserManagementLock(db) {
  try {
    await db.createCollection(LOCK_COLLECTION);
  } catch (error) {
    if (error.code !== 48) {
      throw error;
    }
  }

  const collection = db.collection(LOCK_COLLECTION);
  try {
    await collection.updateOne(
      { _id: LOCK_ID },
      { $setOnInsert: { version: 0 } },
      { upsert: true }
    );
  } catch (error) {
    if (error.code !== 11000 || !await collection.findOne({ _id: LOCK_ID })) {
      throw error;
    }
  }
}

async function withSuperAdminTransaction(operation) {
  let session;
  try {
    const mongoose = require("mongoose");
    session = await mongoose.connection.startSession();
    return await session.withTransaction(async () => {
      const db = mongoose.connection.db;
      if (!db) {
        throw new Error("MongoDB is not connected.");
      }
      const lock = await db.collection(LOCK_COLLECTION).updateOne(
        { _id: LOCK_ID },
        { $inc: { version: 1 } },
        { session }
      );
      if (lock.matchedCount !== 1) {
        throw new Error("The user-management transaction lock is not initialized.");
      }
      return operation(session);
    });
  } catch (error) {
    if (error.status) {
      throw error;
    }
    throw new SuperAdminTransactionError(error);
  } finally {
    if (session) {
      await session.endSession();
    }
  }
}

module.exports = {
  initializeUserManagementLock,
  SuperAdminTransactionError,
  UserManagementStateError,
  withSuperAdminTransaction
};

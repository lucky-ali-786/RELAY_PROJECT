import mongoose from 'mongoose';
import { config } from './env.js';

let mongoConnected = false;

export function isMongoConnected() {
  return mongoConnected && mongoose.connection.readyState === 1;
}

export async function connectDatabase() {
  if (!config.mongodbUri) {
    mongoConnected = false;
    return false;
  }

  try {
    await mongoose.connect(config.mongodbUri, {
      serverSelectionTimeoutMS: config.isProd ? 6000 : 2000,
      connectTimeoutMS: config.isProd ? 6000 : 2000,
    });
    mongoConnected = true;
    console.log('Connected to MongoDB.');
    return true;
  } catch (err) {
    mongoConnected = false;
    console.warn(`MongoDB unavailable (${err.message}); using persistent local store.`);
    return false;
  }
}

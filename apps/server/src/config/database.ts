import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';
export async function connectDatabase() {
  if (!env.MONGODB_URI) {
    logger.warn('MONGODB_URI tanımlı değil. MongoDB bağlantısı kurulmadı.');
    return;
  }
  const atlas = env.MONGODB_URI.startsWith('mongodb+srv://');
  const database = atlas ? 'MongoDB Atlas' : 'Yerel MongoDB';
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    logger.info(`${database} bağlantısı kuruldu.`);
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    logger.error({
      event: atlas ? 'ATLAS_CONNECTION_FAILED' : 'LOCAL_MONGODB_CONNECTION_FAILED',
      errorType: error instanceof Error ? error.name : 'Unknown',
      errorCode: typeof code === 'number' || (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(code)) ? code : undefined,
    }, `${database} bağlantısı kurulamadı.`);
  }
}
export function startDatabaseRetry() {
  if (!env.MONGODB_URI) return undefined;
  const timer = setInterval(() => {
    if (databaseStatus() === 'disconnected') void connectDatabase();
  }, 15000);
  timer.unref();
  return timer;
}
export function databaseStatus(): 'connected' | 'connecting' | 'disconnected' {
  return mongoose.connection.readyState === 1 ? 'connected' : mongoose.connection.readyState === 2 ? 'connecting' : 'disconnected';
}

export class DatabaseUnavailableError extends Error {}

export function requireDatabase() {
  if (databaseStatus() !== 'connected') throw new DatabaseUnavailableError();
}

export function isDatabaseUnavailable(error: unknown): boolean {
  return error instanceof DatabaseUnavailableError
    || error instanceof mongoose.Error.MongooseServerSelectionError
    || error instanceof mongoose.mongo.MongoServerSelectionError
    || error instanceof mongoose.mongo.MongoNetworkError
    || error instanceof mongoose.mongo.MongoNotConnectedError
    || error instanceof mongoose.mongo.MongoTopologyClosedError
    || (error instanceof mongoose.Error && /buffering timed out after \d+ms$/.test(error.message));
}

import Redis from 'ioredis';
import { config } from './env.js';

let redisClient = null;
let redisReady = false;

export function isRedisAvailable() {
  return Boolean(redisClient && redisReady);
}

export function getBullMQConnectionOptions() {
  if (!config.redisUrl) return null;
  return {
    url: config.redisUrl,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
}

export async function connectRedis() {
  if (!config.redisUrl) {
    redisReady = false;
    return null;
  }

  try {
    const client = new Redis(config.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
      connectTimeout: 2000,
      retryStrategy: (times) => {
        if (times > 2) return null;
        return Math.min(times * 200, 1000);
      },
    });

    client.on('error', () => {
      redisReady = false;
    });
    client.on('ready', () => {
      redisReady = true;
    });

    await client.connect();
    await client.ping();
    redisClient = client;
    redisReady = true;
    console.log('Connected to Docker Redis for BullMQ.');
    return client;
  } catch (err) {
    redisReady = false;
    console.warn(`Redis unavailable (${err.message}); using in-process background queues.`);
    return null;
  }
}

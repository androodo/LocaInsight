/******************************************************
 * cache.js
 * LocaInsight Cache Layer
 * 
 * Provides a hybrid caching solution:
 * - In-memory cache for local development (fast, no AWS needed)
 * - DynamoDB cache for production (persistent, scalable)
 * 
 * This caching layer reduces API response times by avoiding
 * redundant calls to Google Maps and OpenAI APIs.
 ******************************************************/

const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  DeleteCommand,
} = require("@aws-sdk/lib-dynamodb");

// Configuration
const CACHE_TTL_SECONDS = 3600; // 1 hour default TTL
const USE_DYNAMODB = process.env.USE_DYNAMODB === "true";
const DYNAMODB_TABLE = process.env.DYNAMODB_CACHE_TABLE || "LocaInsightCache";

// In-memory cache for local development
const memoryCache = new Map();

// DynamoDB client (lazy initialization)
let dynamoClient = null;
let docClient = null;

/**
 * Initialize DynamoDB client
 */
function initDynamoDB() {
  if (dynamoClient) return;

  dynamoClient = new DynamoDBClient({
    region: process.env.AWS_REGION || "us-east-1",
    // For local development with DynamoDB Local
    ...(process.env.DYNAMODB_ENDPOINT && {
      endpoint: process.env.DYNAMODB_ENDPOINT,
    }),
  });

  docClient = DynamoDBDocumentClient.from(dynamoClient, {
    marshallOptions: {
      removeUndefinedValues: true,
    },
  });

  console.log(`[Cache] DynamoDB client initialized (table: ${DYNAMODB_TABLE})`);
}

/**
 * Generate a cache key from request parameters
 * @param {string} prefix - Cache key prefix (e.g., 'places', 'gpt')
 * @param {object} params - Request parameters
 * @returns {string} Cache key
 */
function generateCacheKey(prefix, params) {
  const sortedParams = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return `${prefix}:${sortedParams}`;
}

/**
 * Get item from cache
 * @param {string} key - Cache key
 * @returns {Promise<{data: any, hit: boolean, source: string}>}
 */
async function get(key) {
  const startTime = Date.now();

  if (USE_DYNAMODB) {
    return getDynamoDB(key, startTime);
  }
  return getMemory(key, startTime);
}

/**
 * Get from in-memory cache
 */
function getMemory(key, startTime) {
  const cached = memoryCache.get(key);
  const lookupTime = Date.now() - startTime;

  if (cached) {
    // Check if expired
    if (Date.now() < cached.expiresAt) {
      console.log(`[Cache] MEMORY HIT for key: ${key} (${lookupTime}ms)`);
      return {
        data: cached.data,
        hit: true,
        source: "memory",
        lookupTime,
      };
    }
    // Expired, remove it
    memoryCache.delete(key);
    console.log(`[Cache] MEMORY EXPIRED for key: ${key}`);
  }

  console.log(`[Cache] MEMORY MISS for key: ${key} (${lookupTime}ms)`);
  return { data: null, hit: false, source: "memory", lookupTime };
}

/**
 * Get from DynamoDB cache
 */
async function getDynamoDB(key, startTime) {
  initDynamoDB();

  try {
    const result = await docClient.send(
      new GetCommand({
        TableName: DYNAMODB_TABLE,
        Key: { cacheKey: key },
      })
    );

    const lookupTime = Date.now() - startTime;

    if (result.Item) {
      // Check TTL (DynamoDB TTL can have up to 48hr delay)
      const now = Math.floor(Date.now() / 1000);
      if (result.Item.ttl > now) {
        console.log(`[Cache] DYNAMODB HIT for key: ${key} (${lookupTime}ms)`);
        return {
          data: result.Item.data,
          hit: true,
          source: "dynamodb",
          lookupTime,
        };
      }
      console.log(`[Cache] DYNAMODB EXPIRED for key: ${key}`);
    }

    console.log(`[Cache] DYNAMODB MISS for key: ${key} (${lookupTime}ms)`);
    return { data: null, hit: false, source: "dynamodb", lookupTime };
  } catch (error) {
    console.error(`[Cache] DynamoDB GET error:`, error.message);
    // Fallback to memory cache on error
    return getMemory(key, startTime);
  }
}

/**
 * Set item in cache
 * @param {string} key - Cache key
 * @param {any} data - Data to cache
 * @param {number} ttlSeconds - TTL in seconds (optional)
 * @returns {Promise<void>}
 */
async function set(key, data, ttlSeconds = CACHE_TTL_SECONDS) {
  if (USE_DYNAMODB) {
    await setDynamoDB(key, data, ttlSeconds);
  }
  // Always set in memory cache as well for fastest access
  setMemory(key, data, ttlSeconds);
}

/**
 * Set in memory cache
 */
function setMemory(key, data, ttlSeconds) {
  memoryCache.set(key, {
    data,
    expiresAt: Date.now() + ttlSeconds * 1000,
    createdAt: Date.now(),
  });
  console.log(`[Cache] SET MEMORY key: ${key} (TTL: ${ttlSeconds}s)`);
}

/**
 * Set in DynamoDB cache
 */
async function setDynamoDB(key, data, ttlSeconds) {
  initDynamoDB();

  try {
    const now = Math.floor(Date.now() / 1000);
    await docClient.send(
      new PutCommand({
        TableName: DYNAMODB_TABLE,
        Item: {
          cacheKey: key,
          data,
          ttl: now + ttlSeconds,
          createdAt: new Date().toISOString(),
        },
      })
    );
    console.log(`[Cache] SET DYNAMODB key: ${key} (TTL: ${ttlSeconds}s)`);
  } catch (error) {
    console.error(`[Cache] DynamoDB SET error:`, error.message);
    // Continue without throwing - caching is not critical
  }
}

/**
 * Delete item from cache
 * @param {string} key - Cache key
 */
async function del(key) {
  memoryCache.delete(key);

  if (USE_DYNAMODB) {
    initDynamoDB();
    try {
      await docClient.send(
        new DeleteCommand({
          TableName: DYNAMODB_TABLE,
          Key: { cacheKey: key },
        })
      );
    } catch (error) {
      console.error(`[Cache] DynamoDB DELETE error:`, error.message);
    }
  }
  console.log(`[Cache] DELETED key: ${key}`);
}

/**
 * Clear all items from memory cache
 */
function clearMemory() {
  memoryCache.clear();
  console.log(`[Cache] CLEARED memory cache`);
}

/**
 * Get cache statistics
 */
function getStats() {
  return {
    memorySize: memoryCache.size,
    useDynamoDB: USE_DYNAMODB,
    dynamoDBTable: DYNAMODB_TABLE,
    ttlSeconds: CACHE_TTL_SECONDS,
  };
}

/**
 * Middleware to add response time tracking
 */
function responseTimeMiddleware(req, res, next) {
  const startTime = Date.now();
  
  // Store start time on request for later use
  req.startTime = startTime;

  // Override res.json to add timing info
  const originalJson = res.json.bind(res);
  res.json = function (data) {
    const responseTime = Date.now() - startTime;
    
    // Add timing metadata to response
    const enrichedData = {
      ...data,
      _meta: {
        responseTime: `${responseTime}ms`,
        cached: req.cacheHit || false,
        cacheSource: req.cacheSource || null,
        timestamp: new Date().toISOString(),
      },
    };

    // Log response time
    const cacheStatus = req.cacheHit ? `HIT (${req.cacheSource})` : "MISS";
    console.log(
      `[Timing] ${req.method} ${req.path} - ${responseTime}ms [Cache: ${cacheStatus}]`
    );

    return originalJson(enrichedData);
  };

  next();
}

module.exports = {
  get,
  set,
  del,
  clearMemory,
  getStats,
  generateCacheKey,
  responseTimeMiddleware,
  CACHE_TTL_SECONDS,
};




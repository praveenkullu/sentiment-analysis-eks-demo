import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { createClient } from 'redis';
import { createHash } from 'crypto';
import { register, collectDefaultMetrics, Counter, Histogram } from 'prom-client';
import winston from 'winston';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ========== Logger Setup ==========
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

// ========== Metrics Setup ==========
collectDefaultMetrics({ register });

const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status']
});

const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5]
});

const cacheHitsTotal = new Counter({
  name: 'cache_hits_total',
  help: 'Total number of cache hits'
});

const cacheMissesTotal = new Counter({
  name: 'cache_misses_total',
  help: 'Total number of cache misses'
});

const inferenceRequestsTotal = new Counter({
  name: 'inference_requests_total',
  help: 'Total number of inference service requests',
  labelNames: ['status']
});

const inferenceRequestDuration = new Histogram({
  name: 'inference_request_duration_seconds',
  help: 'Duration of inference requests in seconds',
  buckets: [0.1, 0.5, 1, 2, 5, 10]
});

// ========== Express App Setup ==========
const app = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'OPTIONS'],
}));
app.use(express.json({ limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT || '100'), // limit each IP to 100 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' }
});

app.use('/api/', limiter);

// Request logging middleware
app.use((req, res, next) => {
  const start = Date.now();

  res.on('finish', () => {
    const duration = (Date.now() - start) / 1000;
    const route = req.route ? req.route.path : req.path;

    httpRequestsTotal.labels(req.method, route, res.statusCode).inc();
    httpRequestDuration.labels(req.method, route, res.statusCode).observe(duration);

    logger.info({
      method: req.method,
      path: req.path,
      status: res.statusCode,
      duration: `${duration.toFixed(3)}s`,
      ip: req.ip
    });
  });

  next();
});

// ========== Redis Client Setup ==========
const REDIS_URL = process.env.REDIS_URL || 'redis://cache:6379';
const CACHE_TTL = parseInt(process.env.CACHE_TTL || '3600'); // 1 hour default

let redisClient;
let redisConnected = false;

const initRedis = async () => {
  try {
    redisClient = createClient({
      url: REDIS_URL,
      socket: {
        reconnectStrategy: (retries) => {
          if (retries > 10) {
            logger.error('Redis: Max reconnection attempts reached');
            return new Error('Max reconnection attempts reached');
          }
          const delay = Math.min(retries * 100, 3000);
          logger.info(`Redis: Reconnecting in ${delay}ms...`);
          return delay;
        }
      }
    });

    redisClient.on('error', (err) => {
      logger.error('Redis error:', err);
      redisConnected = false;
    });

    redisClient.on('connect', () => {
      logger.info('Redis: Connected successfully');
      redisConnected = true;
    });

    redisClient.on('disconnect', () => {
      logger.warn('Redis: Disconnected');
      redisConnected = false;
    });

    await redisClient.connect();
  } catch (err) {
    logger.error('Failed to initialize Redis:', err);
    redisConnected = false;
  }
};

// ========== gRPC Client Setup ==========
const PROTO_PATH = join(__dirname, '../../proto/inference.proto');
const INFERENCE_ADDR = process.env.INFERENCE_ADDR || 'inference:50051';

const packageDef = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true
});

const proto = grpc.loadPackageDefinition(packageDef).inference;
const grpcClient = new proto.Inference(INFERENCE_ADDR, grpc.credentials.createInsecure());

// ========== Helper Functions ==========
const generateCacheKey = (text) => {
  const hash = createHash('sha256').update(text.trim().toLowerCase()).digest('hex');
  return `sentiment:${hash}`;
};

const getCachedResult = async (cacheKey) => {
  if (!redisConnected) return null;

  try {
    const cached = await redisClient.get(cacheKey);
    if (cached) {
      cacheHitsTotal.inc();
      return JSON.parse(cached);
    }
    cacheMissesTotal.inc();
    return null;
  } catch (err) {
    logger.error('Cache get error:', err);
    cacheMissesTotal.inc();
    return null;
  }
};

const setCachedResult = async (cacheKey, result) => {
  if (!redisConnected) return;

  try {
    await redisClient.setEx(cacheKey, CACHE_TTL, JSON.stringify(result));
  } catch (err) {
    logger.error('Cache set error:', err);
  }
};

const callInferenceService = (text) => {
  return new Promise((resolve, reject) => {
    const start = Date.now();

    grpcClient.Predict({ text }, (err, response) => {
      const duration = (Date.now() - start) / 1000;
      inferenceRequestDuration.observe(duration);

      if (err) {
        inferenceRequestsTotal.labels('error').inc();
        logger.error('gRPC error:', err);
        reject(err);
      } else {
        inferenceRequestsTotal.labels('success').inc();
        resolve(response);
      }
    });
  });
};

// ========== Routes ==========

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    redis: redisConnected ? 'connected' : 'disconnected',
    uptime: process.uptime()
  });
});

// Metrics endpoint for Prometheus
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// Predict route with caching
app.post('/api/predict', async (req, res) => {
  try {
    const { text } = req.body;

    // Validate input
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'Missing or invalid text input' });
    }

    const trimmedText = text.trim();
    if (trimmedText.length === 0) {
      return res.status(400).json({ error: 'Text cannot be empty' });
    }

    if (trimmedText.length > 10000) {
      return res.status(400).json({ error: 'Text too long (max 10000 characters)' });
    }

    // Check cache first
    const cacheKey = generateCacheKey(trimmedText);
    const cachedResult = await getCachedResult(cacheKey);

    if (cachedResult) {
      logger.info('Cache HIT for request');
      return res.json({ ...cachedResult, cached: true });
    }

    // Cache miss - call inference service
    logger.info('Cache MISS - calling inference service');
    const result = await callInferenceService(trimmedText);

    // Store in cache
    await setCachedResult(cacheKey, result);

    res.json({ ...result, cached: false });

  } catch (error) {
    logger.error('Predict error:', error);

    if (error.code === grpc.status.UNAVAILABLE) {
      return res.status(503).json({
        error: 'Inference service unavailable',
        details: 'Please try again later'
      });
    }

    res.status(500).json({
      error: 'Internal server error',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Root route
app.get('/', (req, res) => {
  res.json({
    service: 'API Gateway',
    version: '2.0.0',
    status: 'running',
    endpoints: {
      health: '/health',
      metrics: '/metrics',
      predict: 'POST /api/predict'
    }
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ========== Server Startup ==========
const PORT = process.env.PORT || 3001;

const startServer = async () => {
  // Initialize Redis
  await initRedis();

  // Start HTTP server
  app.listen(PORT, '0.0.0.0', () => {
    logger.info(`API Gateway running on port ${PORT}`);
    logger.info(`Inference service: ${INFERENCE_ADDR}`);
    logger.info(`Redis: ${REDIS_URL}`);
    logger.info(`Cache TTL: ${CACHE_TTL}s`);
    logger.info(`Rate limit: ${process.env.RATE_LIMIT || 100} requests per 15 minutes`);
  });
};

// Graceful shutdown
const shutdown = async () => {
  logger.info('Shutting down gracefully...');

  if (redisClient) {
    await redisClient.quit();
  }

  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

startServer().catch((err) => {
  logger.error('Failed to start server:', err);
  process.exit(1);
});

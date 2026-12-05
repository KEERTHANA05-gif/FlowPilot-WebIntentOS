import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');

export const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/flowpilot',
  ollamaUrl: process.env.OLLAMA_URL || 'http://127.0.0.1:11434/api/chat',
  ollamaModel: process.env.OLLAMA_MODEL || 'qwen2.5:3b',
  ollamaTimeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS) || 25000,
  jwtSecret:
    process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
      ? process.env.JWT_SECRET.trim()
      : ephemeralJwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  allowedOrigins: (
    process.env.CLIENT_URL ||
    process.env.APP_URL ||
    'http://localhost:3000,http://localhost:5173'
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
};

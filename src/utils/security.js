import crypto from 'crypto';

// Security utilities for FlashMarket

const SECRET_KEY = process.env.FLASHMARKET_SECRET || 'dev-secret-change-in-prod';

// Generate secure token
export function generateToken(length = 32) {
  return crypto.randomBytes(length).toString('hex');
}

// Hash sensitive data
export function hash(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

// Encrypt API key (for storage)
export function encrypt(text) {
  const key = crypto.scryptSync(SECRET_KEY, 'salt', 32);
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

// Decrypt API key
export function decrypt(text) {
  try {
    const key = crypto.scryptSync(SECRET_KEY, 'salt', 32);
    const [ivHex, encrypted] = text.split(':');
    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return null;
  }
}

// Rate limiting (simple in-memory)
const rateLimitMap = new Map();

export function rateLimit(key, maxRequests = 100, windowMs = 60000) {
  const now = Date.now();
  const record = rateLimitMap.get(key) || { count: 0, resetAt: now + windowMs };
  
  if (now > record.resetAt) {
    record.count = 1;
    record.resetAt = now + windowMs;
  } else {
    record.count++;
  }
  
  rateLimitMap.set(key, record);
  
  if (record.count > maxRequests) {
    return { allowed: false, retryAfter: record.resetAt - now };
  }
  return { allowed: true, remaining: maxRequests - record.count };
}

// Input sanitization
export function sanitize(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/[<>]/g, '') // Remove < and >
    .replace(/javascript:/gi, '') // Remove js protocols
    .replace(/on\w+=/gi, '') // Remove event handlers
    .trim()
    .slice(0, 10000); // Limit length
}

// Validate ETH address
export function isValidEthAddress(address) {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

// Validate amount
export function isValidAmount(amount) {
  const num = parseFloat(amount);
  return !isNaN(num) && num > 0 && num < 1000; // Max 1000 ETH
}

// Audit log
import fs from 'fs';

const AUDIT_LOG = '/tmp/flashmarket_audit.log';

export function audit(action, data) {
  const entry = {
    timestamp: new Date().toISOString(),
    action,
    data: JSON.stringify(data)
  };
  fs.appendFileSync(AUDIT_LOG, JSON.stringify(entry) + '\n');
}

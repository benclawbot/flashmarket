import crypto from 'crypto';

// Security utilities - production grade

const SECRET_KEY = process.env.FLASHMARKET_SECRET || crypto.randomBytes(32).toString('hex');
const SALT = 'flashmarket-salt-v1';

// Generate secure token
export function generateToken(length = 32) {
  return crypto.randomBytes(length).toString('hex');
}

// Hash with salt (for passwords/keys)
export function hash(data) {
  return crypto.createHash('sha256').update(data + SALT).digest('hex');
}

// PBKDF2 key derivation
export function deriveKey(password, salt = SALT) {
  return crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
}

// Encrypt sensitive data
export function encrypt(text) {
  const key = crypto.scryptSync(SECRET_KEY, SALT, 32);
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return iv.toString('hex') + ':' + authTag + ':' + encrypted;
}

// Decrypt sensitive data
export function decrypt(encryptedData) {
  try {
    const [ivHex, authTagHex, encrypted] = encryptedData.split(':');
    const key = crypto.scryptSync(SECRET_KEY, SALT, 32);
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return null;
  }
}

// Rate limiting with sliding window
const rateLimitMap = new Map();

export function rateLimit(key, maxRequests = 50, windowMs = 60000) {
  const now = Date.now();
  const windowStart = now - windowMs;
  
  let record = rateLimitMap.get(key);
  if (!record || record.windowStart < windowStart) {
    record = { windowStart: now, requests: [] };
  }
  
  // Clean old requests
  record.requests = record.requests.filter(t => t > windowStart);
  
  // Check limit
  if (record.requests.length >= maxRequests) {
    const retryAfter = Math.ceil((record.requests[0] + windowMs - now) / 1000);
    return { allowed: false, retryAfter };
  }
  
  // Add current request
  record.requests.push(now);
  rateLimitMap.set(key, record);
  
  return { allowed: true, remaining: maxRequests - record.requests.length };
}

// Input validation & sanitization
export function sanitize(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/[<>'"]/g, '') // Remove quotes and angle brackets
    .replace(/javascript:/gi, '')
    .replace(/data:/gi, '')
    .replace(/on\w+=/gi, '')
    .trim()
    .slice(0, 10000);
}

// Validate email
export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Validate ETH address
export function isValidEthAddress(address) {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

// Validate amount (positive number, max 1000 ETH)
export function isValidAmount(amount) {
  const num = parseFloat(amount);
  return !isNaN(num) && num > 0 && num <= 1000;
}

// Validate URL (safe URLs only)
export function isValidUrl(url) {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

// Sanitize object recursively
export function sanitizeObject(obj) {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return sanitize(obj);
  if (typeof obj === 'number' || typeof obj === 'boolean') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeObject);
  if (typeof obj === 'object') {
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
      sanitized[key] = sanitizeObject(value);
    }
    return sanitized;
  }
  return obj;
}

// Audit logging
import fs from 'fs';
import path from 'path';

const AUDIT_DIR = process.env.FLASHMARKET_AUDIT_DIR || '/tmp/flashmarket_audit';

function getAuditFile() {
  const today = new Date().toISOString().split('T')[0];
  return path.join(AUDIT_DIR, `${today}.log`);
}

export function audit(action, data) {
  try {
    if (!fs.existsSync(AUDIT_DIR)) {
      fs.mkdirSync(AUDIT_DIR, { mode: 0o700 });
    }
    const entry = {
      timestamp: new Date().toISOString(),
      action,
      ...data
    };
    fs.appendFileSync(getAuditFile(), JSON.stringify(entry) + '\n');
  } catch (e) {
    console.error('Audit log error:', e.message);
  }
}

// Request ID for tracing
export function generateRequestId() {
  return `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

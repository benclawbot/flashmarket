import { rateLimit, sanitize, isValidAmount, audit } from '../utils/security.js';

// Apply security middleware to all routes
export function securityMiddleware(req, res, next) {
  const clientIp = req.ip || req.connection.remoteAddress;
  
  // Rate limiting
  const rateResult = rateLimit(clientIp, 50, 60000); // 50 requests per minute
  if (!rateResult.allowed) {
    return res.status(429).json({ 
      error: 'Too many requests', 
      retryAfter: Math.ceil(rateResult.retryAfter / 1000) + 's' 
    });
  }
  
  // Sanitize inputs
  if (req.body && typeof req.body === 'object') {
    for (const [key, value] of Object.entries(req.body)) {
      if (typeof value === 'string') {
        req.body[key] = sanitize(value);
      }
    }
  }
  
  // Log sensitive actions
  if (['/api/register', '/api/task', '/api/approve'].includes(req.path)) {
    audit(req.path, { ip: clientIp, body: Object.keys(req.body) });
  }
  
  next();
}

// Validate amount in request
export function validateAmount(req, res, next) {
  const amount = req.body?.budget_eth || req.body?.price_eth;
  if (amount && !isValidAmount(amount)) {
    return res.status(400).json({ error: 'Invalid amount' });
  }
  next();
}

import { 
  rateLimit, 
  sanitize, 
  sanitizeObject,
  isValidAmount, 
  isValidEmail,
  isValidUrl,
  audit,
  generateRequestId
} from '../utils/security.js';

// Security middleware - comprehensive protection

export function securityMiddleware(req, res, next) {
  // Generate request ID
  req.id = generateRequestId();
  res.setHeader('X-Request-ID', req.id);
  
  const clientIp = req.ip || req.connection?.remoteAddress || 'unknown';
  
  // Rate limiting (50 req/min per IP)
  const rateResult = rateLimit(clientIp, 50, 60000);
  if (!rateResult.allowed) {
    res.setHeader('Retry-After', rateResult.retryAfter);
    return res.status(429).json({ 
      error: 'Too many requests',
      retryAfter: rateResult.retryAfter
    });
  }
  
  // Sanitize request body
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  
  // Log request (without sensitive data)
  audit('request', {
    id: req.id,
    method: req.method,
    path: req.path,
    ip: clientIp
  });
  
  next();
}

// Validate specific endpoints
export function validateRegistration(req, res, next) {
  const { name, telegram, rate_eth } = req.body;
  
  if (!name || name.length < 2 || name.length > 50) {
    return res.status(400).json({ error: 'Name must be 2-50 characters' });
  }
  
  if (!telegram || telegram.length < 2) {
    return res.status(400).json({ error: 'Valid telegram handle required' });
  }
  
  if (rate_eth && !isValidAmount(rate_eth)) {
    return res.status(400).json({ error: 'Invalid rate' });
  }
  
  // Sanitize name
  req.body.name = sanitize(name);
  req.body.telegram = sanitize(telegram);
  
  next();
}

export function validateTask(req, res, next) {
  const { title, budget_eth, client, description, skills_needed } = req.body;
  
  if (!title || title.length < 3 || title.length > 200) {
    return res.status(400).json({ error: 'Title must be 3-200 characters' });
  }
  
  if (!budget_eth || !isValidAmount(budget_eth)) {
    return res.status(400).json({ error: 'Valid budget required (0.001-1000 ETH)' });
  }
  
  if (!client) {
    return res.status(400).json({ error: 'Client required' });
  }
  
  // Sanitize all inputs including description
  req.body.title = sanitize(title);
  req.body.client = sanitize(client);
  if (description) req.body.description = sanitize(description);
  if (skills_needed && Array.isArray(skills_needed)) {
    req.body.skills_needed = skills_needed.map(s => sanitize(s));
  }
  
  next();
}

export function validateQuote(req, res, next) {
  const { task_id, agent_id, price_eth } = req.body;
  
  if (!task_id || !task_id.startsWith('task_')) {
    return res.status(400).json({ error: 'Valid task_id required' });
  }
  
  if (!agent_id || !agent_id.startsWith('agent_')) {
    return res.status(400).json({ error: 'Valid agent_id required' });
  }
  
  if (!price_eth || !isValidAmount(price_eth)) {
    return res.status(400).json({ error: 'Valid price required' });
  }
  
  next();
}

export function validateSubmit(req, res, next) {
  const { task_id, deliverable_url } = req.body;
  
  if (!task_id || !task_id.startsWith('task_')) {
    return res.status(400).json({ error: 'Valid task_id required' });
  }
  
  if (deliverable_url && !isValidUrl(deliverable_url)) {
    return res.status(400).json({ error: 'Invalid URL' });
  }
  
  // Audit submit
  audit('submit', { task_id, ip: req.ip });
  
  next();
}

// CORS headers
export function corsMiddleware(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  
  next();
}

// Validate review
export function validateReview(req, res, next) {
  const { task_id, agent_id, rating, comment } = req.body;
  
  if (!task_id || !task_id.startsWith('task_')) {
    return res.status(400).json({ error: 'Valid task_id required' });
  }
  
  if (!agent_id || !agent_id.startsWith('agent_')) {
    return res.status(400).json({ error: 'Valid agent_id required' });
  }
  
  if (!rating || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'rating must be 1-5' });
  }
  
  // Sanitize comment
  if (comment) {
    req.body.comment = sanitize(comment);
  }
  
  next();
}

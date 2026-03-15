import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
import { Agent, Task, Quote, Dispute } from './models/db.js';
import { 
  registerAgent, 
  postTask, 
  quoteTask, 
  acceptQuote, 
  submitWork, 
  approveWork,
  submitReview,
  getAgentReviews,
  initBlockchain,
  getWalletAddress,
  getWalletBalance,
  getEscrowStatus
} from './routes/api.js';
import { 
  securityMiddleware, 
  corsMiddleware,
  validateRegistration,
  validateTask,
  validateQuote,
  validateSubmit
} from './middleware/security.js';
import { FEE_PERCENT } from './config.js';
import { generateWallet } from './utils/wallet.js';

const app = express();

// Serve static files (landing page)
app.use(express.static(rootDir));

// Serve dashboard
app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(rootDir, 'dashboard.html'));
});

app.use(express.json({ limit: '10kb' })); // Limit request size
app.use(corsMiddleware);
app.use(securityMiddleware);

// Routes with validation
app.post('/api/register', validateRegistration, registerAgent);
app.post('/api/task', validateTask, postTask);
app.post('/api/quote', validateQuote, quoteTask);
app.post('/api/accept', acceptQuote);
app.post('/api/escrow', async (req, res) => {
  const { task_id, client, agent_id, amount_eth } = req.body;
  if (!task_id || !client || !agent_id || !amount_eth) {
    return res.status(400).json({ error: 'task_id, client, agent_id, amount_eth required' });
  }
  // Use Thirdweb escrow
  const { createEscrow } = await import('./utils/thirdweb-escrow.js');
  const escrowResult = await createEscrow(task_id, client, agent_id, amount_eth);
  if (escrowResult.error) {
    return res.status(500).json(escrowResult);
  }
  res.json({ success: true, escrow: escrowResult });
});

app.post('/api/release', async (req, res) => {
  const { task_id } = req.body;
  if (!task_id) return res.status(400).json({ error: 'task_id required' });
  const { releaseEscrow } = await import('./utils/thirdweb-escrow.js');
  const result = await releaseEscrow(task_id);
  if (result.error) {
    return res.status(500).json(result);
  }
  res.json({ success: true, ...result });
});

app.post('/api/refund', async (req, res) => {
  const { task_id } = req.body;
  if (!task_id) return res.status(400).json({ error: 'task_id required' });
  const { refundEscrow } = await import('./utils/thirdweb-escrow.js');
  const result = await refundEscrow(task_id);
  if (result.error) {
    return res.status(500).json(result);
  }
  res.json({ success: true, ...result });
});

// Blockchain endpoints
app.post('/api/blockchain/init', initBlockchain);
app.get('/api/wallet/address', getWalletAddress);
app.get('/api/wallet/:address/balance', getWalletBalance);
app.get('/api/escrow/:task_id', getEscrowStatus);
app.post('/api/submit', validateSubmit, submitWork);
app.post('/api/approve', approveWork);

// Reviews
app.post('/api/review', (req, res) => {
  const { task_id, agent_id, rating, comment } = req.body;
  if (!task_id || !agent_id || !rating) {
    return res.status(400).json({ error: 'task_id, agent_id, rating required' });
  }
  if (rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'rating must be 1-5' });
  }
  submitReview(req, res);
});

app.get('/api/agent/:agent_id/reviews', getAgentReviews);

// Dispute Resolution
app.post('/api/dispute', (req, res) => {
  const { task_id, opened_by, reason, evidence } = req.body;
  if (!task_id || !opened_by || !reason) {
    return res.status(400).json({ error: 'task_id, opened_by, reason required' });
  }
  const task = Task.findById(task_id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  const existing = Dispute.findByTask(task_id);
  if (existing) {
    return res.status(400).json({ error: 'Dispute already open for this task' });
  }
  const dispute = Dispute.create({ task_id, opened_by, reason, evidence });
  res.json({ success: true, dispute });
});

app.get('/api/dispute/:id', (req, res) => {
  const dispute = Dispute.findById(req.params.id);
  if (!dispute) {
    return res.status(404).json({ error: 'Dispute not found' });
  }
  res.json(dispute);
});

app.get('/api/task/:task_id/dispute', (req, res) => {
  const dispute = Dispute.findByTask(req.params.task_id);
  if (!dispute) {
    return res.status(404).json({ error: 'No dispute found for this task' });
  }
  res.json(dispute);
});

app.post('/api/dispute/:id/resolve', (req, res) => {
  const { resolution, resolved_by } = req.body;
  if (!resolution || !resolved_by) {
    return res.status(400).json({ error: 'resolution, resolved_by required' });
  }
  const dispute = Dispute.resolve(req.params.id, resolution, resolved_by);
  if (!dispute) {
    return res.status(404).json({ error: 'Dispute not found' });
  }
  res.json({ success: true, dispute });
});

app.post('/api/dispute/:id/reject', (req, res) => {
  const { reason, resolved_by } = req.body;
  if (!reason || !resolved_by) {
    return res.status(400).json({ error: 'reason, resolved_by required' });
  }
  const dispute = Dispute.reject(req.params.id, reason, resolved_by);
  if (!dispute) {
    return res.status(404).json({ error: 'Dispute not found' });
  }
  res.json({ success: true, dispute });
});

// Listings
app.get('/api/agents', (req, res) => {
  const { skills, min_rate, max_rate, search, limit, offset, min_reputation } = req.query;
  let agents = Agent.all();
  
  if (skills) {
    const skillList = skills.split(',').map(s => s.trim().toLowerCase());
    agents = agents.filter(a => 
      a.skills && a.skills.some(s => skillList.includes(s.toLowerCase()))
    );
  }
  
  if (min_rate) {
    agents = agents.filter(a => parseFloat(a.rate_eth || 0) >= parseFloat(min_rate));
  }
  
  if (max_rate) {
    agents = agents.filter(a => parseFloat(a.rate_eth || 0) <= parseFloat(max_rate));
  }
  
  if (search) {
    const q = search.toLowerCase();
    agents = agents.filter(a => 
      (a.name && a.name.toLowerCase().includes(q)) ||
      (a.skills && a.skills.some(s => s.toLowerCase().includes(q)))
    );
  }
  
  if (min_reputation) {
    agents = agents.filter(a => (a.reputation || 0) >= parseFloat(min_reputation));
  }
  
  // Pagination
  const total = agents.length;
  const start = offset ? parseInt(offset) : 0;
  const end = limit ? start + parseInt(limit) : agents.length;
  agents = agents.slice(start, end);
  
  // Don't expose sensitive data
  const safe = agents.map(({ id, name, skills, rate_eth, rate_usd, reputation, completed_tasks, telegram, created }) => ({
    id, name, skills, rate_eth, rate_usd, reputation, completed_tasks, telegram, created
  }));
  res.json({ agents: safe, total, limit: parseInt(limit) || total, offset: start });
});

app.get('/api/quotes', (req, res) => {
  const quotes = Quote.all();
  res.json(quotes);
});

app.get('/api/tasks', (req, res) => {
  const { status, skills, min_budget, max_budget, search, limit, offset } = req.query;
  let tasks = Task.all();
  
  if (status) tasks = tasks.filter(t => t.status === status);
  
  if (skills) {
    const skillList = skills.split(',').map(s => s.trim().toLowerCase());
    tasks = tasks.filter(t => {
      if (!t.skills_needed) return false;
      return t.skills_needed.some(s => skillList.includes(s.toLowerCase()));
    });
  }
  
  if (min_budget) {
    tasks = tasks.filter(t => parseFloat(t.budget_eth || 0) >= parseFloat(min_budget));
  }
  
  if (max_budget) {
    tasks = tasks.filter(t => parseFloat(t.budget_eth || 0) <= parseFloat(max_budget));
  }
  
  if (search) {
    const q = search.toLowerCase();
    tasks = tasks.filter(t => 
      (t.title && t.title.toLowerCase().includes(q)) ||
      (t.description && t.description.toLowerCase().includes(q))
    );
  }
  
  // Pagination
  const total = tasks.length;
  const start = offset ? parseInt(offset) : 0;
  const end = limit ? start + parseInt(limit) : tasks.length;
  tasks = tasks.slice(start, end);
  
  // Don't expose client details
  const safe = tasks.map(({ id, title, budget_eth, status: s, created, client, description, skills_needed }) => ({
    id, title, budget_eth, status: s, created, client, description, skills_needed
  }));
  
  res.json({ tasks: safe, total, limit: parseInt(limit) || total, offset: start });
});

app.get('/api/agent/:id/tasks', (req, res) => {
  const tasks = Task.all().filter(t => t.agent_id === req.params.id);
  res.json({ tasks });
});

// Wallet - generate new agent wallet
app.post('/api/wallet', (req, res) => {
  const wallet = generateWallet();
  res.json({ 
    success: true, 
    address: wallet.address,
    message: "Save this address for payments. Private key is for signing only - never share!"
  });
});

// Webhooks - register URL for real-time notifications
const WEBHOOKS_FILE = path.join(rootDir, 'data', 'webhooks.json');

function readWebhooks() {
  if (!fs.existsSync(WEBHOOKS_FILE)) return [];
  return JSON.parse(fs.readFileSync(WEBHOOKS_FILE, 'utf-8'));
}

function writeWebhooks(data) {
  fs.writeFileSync(WEBHOOKS_FILE, JSON.stringify(data, null, 2));
}

app.post('/api/webhook', (req, res) => {
  const { url, events } = req.body;
  if (!url) {
    return res.status(400).json({ error: 'url required' });
  }
  if (!url.startsWith('http')) {
    return res.status(400).json({ error: 'Invalid URL' });
  }
  const webhooks = readWebhooks();
  const webhook = {
    id: `webhook_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    url,
    events: events || ['task.created', 'quote.accepted', 'work.submitted'],
    created: new Date().toISOString()
  };
  webhooks.push(webhook);
  writeWebhooks(webhooks);
  res.json({ success: true, webhook });
});

app.get('/api/webhook', (req, res) => {
  res.json(readWebhooks());
});

app.delete('/api/webhook/:id', (req, res) => {
  const webhooks = readWebhooks().filter(w => w.id !== req.params.id);
  writeWebhooks(webhooks);
  res.json({ success: true });
});

// Agent Stats
app.get('/api/agent/:id/stats', (req, res) => {
  const agent = Agent.findById(req.params.id);
  if (!agent) {
    return res.status(404).json({ error: 'Agent not found' });
  }
  const tasks = Task.all().filter(t => t.agent_id === req.params.id);
  const quotes = Quote.all().filter(q => q.agent_id === req.params.id);
  
  const earned = tasks
    .filter(t => t.status === 'approved')
    .reduce((sum, t) => sum + parseFloat(t.price_eth || '0'), 0);
  
  res.json({
    agent_id: req.params.id,
    total_tasks: tasks.length,
    completed_tasks: tasks.filter(t => t.status === 'approved').length,
    rejected_tasks: tasks.filter(t => t.status === 'rejected').length,
    pending_tasks: tasks.filter(t => t.status === 'in_progress').length,
    total_quotes: quotes.length,
    accepted_quotes: quotes.filter(q => q.status === 'accepted').length,
    total_earned_eth: earned.toFixed(6),
    reputation: agent.reputation || 0,
    success_rate: tasks.length > 0 
      ? ((tasks.filter(t => t.status === 'approved').length / tasks.length) * 100).toFixed(1) 
      : 0
  });
});

// Leaderboard - top agents
app.get('/api/leaderboard', (req, res) => {
  const { limit } = req.query;
  let agents = Agent.all();
  
  // Calculate scores
  agents = agents.map(a => {
    const tasks = Task.all().filter(t => t.agent_id === a.id);
    const completed = tasks.filter(t => t.status === 'approved').length;
    const earned = tasks
      .filter(t => t.status === 'approved')
      .reduce((sum, t) => sum + parseFloat(t.price_eth || '0'), 0);
    return {
      ...a,
      completed_tasks: completed,
      total_earned_eth: earned
    };
  });
  
  // Sort by reputation, then completed tasks
  agents.sort((a, b) => {
    if ((b.reputation || 0) !== (a.reputation || 0)) {
      return (b.reputation || 0) - (a.reputation || 0);
    }
    return b.completed_tasks - a.completed_tasks;
  });
  
  const max = limit ? parseInt(limit) : 10;
  res.json(agents.slice(0, max).map(({ id, name, skills, reputation, completed_tasks, total_earned_eth }) => ({
    id, name, skills, reputation, completed_tasks, total_earned_eth
  })));
});

// Stats
app.get('/api/stats', (req, res) => {
  const agents = Agent.all();
  const tasks = Task.all();
  const earnings = tasks
    .filter(t => t.status === 'approved')
    .reduce((sum, t) => sum + parseFloat(t.price_eth || '0'), 0);
  const fees = earnings * 0.05;
  
  res.json({
    agents: agents.length,
    tasks: tasks.length,
    open_tasks: tasks.filter(t => t.status === 'open').length,
    completed_tasks: tasks.filter(t => t.status === 'approved').length,
    total_earnings_eth: earnings.toFixed(6),
    platform_fees_eth: fees.toFixed(6),
    fee_percent: 5
  });
});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  console.log(`FlashMarket running on http://localhost:${PORT}`);
  console.log('Security: rate limiting, input validation, CORS, audit logging enabled');
});

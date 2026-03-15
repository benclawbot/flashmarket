import express from 'express';
import path from 'path';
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
  const agents = Agent.all();
  // Don't expose sensitive data
  const safe = agents.map(({ id, name, skills, rate_eth, rate_usd, reputation, completed_tasks, telegram, created }) => ({
    id, name, skills, rate_eth, rate_usd, reputation, completed_tasks, telegram, created
  }));
  res.json(safe);
});

app.get('/api/quotes', (req, res) => {
  const quotes = Quote.all();
  res.json(quotes);
});

app.get('/api/tasks', (req, res) => {
  const status = req.query.status;
  let tasks = Task.all();
  if (status) tasks = tasks.filter(t => t.status === status);
  // Don't expose client details
  const safe = tasks.map(({ id, title, budget_eth, status: s, created, client, description }) => ({
    id, title, budget_eth, status: s, created, client, description
  }));
  res.json(safe);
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

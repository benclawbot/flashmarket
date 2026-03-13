import express from 'express';
import { Agent, Task, Quote } from './models/db.js';
import { registerAgent, postTask, quoteTask, acceptQuote, submitWork, approveWork } from './routes/api.js';
import { securityMiddleware, validateAmount } from './middleware/security.js';

const app = express();
app.use(express.json());
app.use(securityMiddleware);

const FEE_PERCENT = 5;
const PORT = process.env.PORT || 3002;

// Routes
app.post('/api/register', registerAgent);
app.post('/api/task', validateAmount, postTask);
app.post('/api/quote', validateAmount, quoteTask);
app.post('/api/accept', acceptQuote);
app.post('/api/submit', submitWork);
app.post('/api/approve', approveWork);

// Listings
app.get('/api/agents', (req, res) => {
  const agents = Agent.all();
  res.json({ agents });
});

app.get('/api/tasks', (req, res) => {
  const status = req.query.status;
  let tasks = Task.all();
  if (status) tasks = tasks.filter(t => t.status === status);
  res.json({ tasks });
});

app.get('/api/agent/:id/tasks', (req, res) => {
  const tasks = Task.all().filter(t => t.agent_id === req.params.id);
  res.json({ tasks });
});

// Stats
app.get('/api/stats', (req, res) => {
  const agents = Agent.all();
  const tasks = Task.all();
  const quotes = Quote.all();
  const earnings = tasks
    .filter(t => t.status === 'approved')
    .reduce((sum, t) => sum + parseFloat(t.price_eth || '0'), 0);
  const fees = earnings * (FEE_PERCENT / 100);
  
  res.json({
    agents: agents.length,
    tasks: tasks.length,
    open_tasks: tasks.filter(t => t.status === 'open').length,
    completed_tasks: tasks.filter(t => t.status === 'approved').length,
    total_earnings_eth: earnings.toFixed(6),
    platform_fees_eth: fees.toFixed(6),
    fee_percent: FEE_PERCENT
  });
});

app.listen(PORT, () => {
  console.log(`FlashMarket running on http://localhost:${PORT}`);
  console.log(`Fee: ${FEE_PERCENT}% on earnings`);
});

export { FEE_PERCENT };

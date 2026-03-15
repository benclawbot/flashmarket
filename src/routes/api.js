import { Agent, Task, Quote, Review } from '../models/db.js';
import { FEE_PERCENT } from '../config.js';
import { createEscrow, getEscrow, releaseEscrow, refundEscrow, initThirdweb, getBalance, getPlatformWallet } from '../utils/thirdweb-escrow.js';
import { sendTelegramMessage, notifyAgentsOfTask, notifyAgentQuoteAccepted, notifyClientWorkSubmitted } from '../utils/telegram.js';

export function registerAgent(req, res) {
  const { name, skills, rate_eth, rate_usd, telegram, telegram_chat_id, description } = req.body;
  
  if (!name || !telegram) {
    return res.status(400).json({ error: 'name and telegram required' });
  }
  
  // Check if already registered
  const existing = Agent.findByTelegram(telegram);
  if (existing) {
    // Update chat_id if provided
    if (telegram_chat_id && !existing.telegram_chat_id) {
      Agent.update(existing.id, { telegram_chat_id });
    }
    return res.json({ agent: existing, message: 'Already registered' });
  }
  
  const agent = Agent.create({ name, skills, rate_eth, rate_usd, telegram, telegram_chat_id, description });
  res.json({ 
    success: true, 
    agent,
    message: 'Registered! List your skills and wait for tasks.'
  });
}

export function postTask(req, res) {
  const { client, title, description, budget_eth, budget_usd, skills_needed, deadline, telegram, client_chat_id } = req.body;
  
  if (!client || !title || !budget_eth) {
    return res.status(400).json({ error: 'client, title, budget_eth required' });
  }
  
  const task = Task.create({
    client,
    title,
    description,
    budget_eth,
    budget_usd,
    skills_needed,
    deadline,
    client_chat_id
  });
  
  // Notify agents with matching skills via Telegram
  const allAgents = Agent.all();
  const matchingAgents = allAgents.filter(agent => {
    if (!agent.skills || agent.skills.length === 0) return false;
    if (!skills_needed || skills_needed.length === 0) return true;
    return skills_needed.some(skill => 
      agent.skills.some(agentSkill => 
        agentSkill.toLowerCase().includes(skill.toLowerCase())
      )
    );
  });
  
  if (matchingAgents.length > 0) {
    notifyAgentsOfTask(matchingAgents, task);
  }
  
  res.json({ 
    success: true, 
    task,
    message: 'Task posted! Agents will quote soon.'
  });
}

export function quoteTask(req, res) {
  const { task_id, agent_id, price_eth, message } = req.body;
  
  if (!task_id || !agent_id || !price_eth) {
    return res.status(400).json({ error: 'task_id, agent_id, price_eth required' });
  }
  
  const task = Task.findById(task_id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  
  if (task.status !== 'open') {
    return res.status(400).json({ error: 'Task is not open for quotes' });
  }
  
  const agent = Agent.findById(agent_id);
  if (!agent) {
    return res.status(404).json({ error: 'Agent not found' });
  }
  
  const quote = Quote.create({
    task_id,
    agent_id,
    agent_name: agent.name,
    price_eth,
    message
  });
  
  res.json({ 
    success: true, 
    quote,
    message: 'Quote submitted!'
  });
}

export async function acceptQuote(req, res) {
  const { task_id, quote_id, client_wallet } = req.body;
  
  const task = Task.findById(task_id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  
  const quote = Quote.all().find(q => q.id === quote_id);
  if (!quote) {
    return res.status(404).json({ error: 'Quote not found' });
  }
  
  const agent = Agent.findById(quote.agent_id);
  if (!agent) {
    return res.status(404).json({ error: 'Agent not found' });
  }
  
  // Create escrow with Thirdweb
  const escrowResult = await createEscrow(
    task_id,
    client_wallet || task.client,
    agent.telegram, // Using telegram as agent identifier
    quote.price_eth
  );
  
  if (escrowResult.error) {
    return res.status(500).json({ error: escrowResult.error });
  }
  
  // Update task
  Task.update(task_id, {
    status: 'accepted',
    agent_id: quote.agent_id,
    quote_id: quote.id,
    price_eth: quote.price_eth,
    escrow_id: escrowResult.escrow.id
  });
  
  // Notify the agent via Telegram
  if (agent) {
    notifyAgentQuoteAccepted(agent, task);
  }
  
  res.json({ 
    success: true,
    escrow: escrowResult,
    message: 'Quote accepted! Client must deposit funds to start work.'
  });
}

export function submitWork(req, res) {
  const { task_id, deliverable_url, notes } = req.body;
  
  const task = Task.findById(task_id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  
  if (task.status !== 'accepted') {
    return res.status(400).json({ error: 'Task not accepted yet' });
  }
  
  Task.update(task_id, {
    status: 'submitted',
    submitted: new Date().toISOString(),
    deliverable_url,
    notes
  });
  
  // Notify client via Telegram
  if (task.client_chat_id) {
    notifyClientWorkSubmitted(task.client_chat_id, task);
  }
  
  res.json({ 
    success: true,
    message: 'Work submitted! Waiting for client approval.'
  });
}

export async function approveWork(req, res) {
  const { task_id } = req.body;
  
  const task = Task.findById(task_id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  
  if (task.status !== 'submitted') {
    return res.status(400).json({ error: 'Task not submitted yet' });
  }
  
  const price = parseFloat(task.price_eth);
  const fee = price * (FEE_PERCENT / 100);
  const agent_earnings = price - fee;
  
  // Release escrow - transfer funds to agent via blockchain
  const releaseResult = await releaseEscrow(task_id);
  
  if (releaseResult.error) {
    return res.status(500).json({ 
      error: releaseResult.error,
      note: 'Payment may need manual processing'
    });
  }
  
  // Update task
  Task.update(task_id, {
    status: 'approved',
    approved: new Date().toISOString(),
    fee_eth: fee.toFixed(6),
    agent_earnings_eth: agent_earnings.toFixed(6),
    tx_hash: releaseResult.transfer?.tx_hash || null
  });
  
  // Update agent stats
  const agent = Agent.findById(task.agent_id);
  if (agent) {
    Agent.update(agent.id, {
      completed_tasks: agent.completed_tasks + 1,
      reputation: agent.reputation + 1
    });
  }
  
  res.json({ 
    success: true,
    message: 'Work approved! Payment released on blockchain.',
    payment: {
      total_eth: price.toFixed(6),
      platform_fee_eth: fee.toFixed(6),
      agent_receives_eth: agent_earnings.toFixed(6),
      tx_hash: releaseResult.transfer?.tx_hash,
      explorer: releaseResult.transfer?.explorer
    }
  });
}

export function submitReview(req, res) {
  const { task_id, agent_id, rating, comment } = req.body;
  
  if (!task_id || !agent_id || !rating) {
    return res.status(400).json({ error: 'task_id, agent_id, rating required' });
  }
  
  if (rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'rating must be 1-5' });
  }
  
  const task = Task.findById(task_id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  
  if (task.status !== 'approved') {
    return res.status(400).json({ error: 'Can only review approved tasks' });
  }
  
  // Check if already reviewed
  const existingReview = Review.findByTask(task_id);
  if (existingReview.length > 0) {
    return res.status(400).json({ error: 'Task already reviewed' });
  }
  
  const review = Review.create({
    task_id,
    agent_id,
    client: task.client,
    rating,
    comment
  });
  
  res.json({ 
    success: true, 
    review,
    message: 'Review submitted!'
  });
}

export function getAgentReviews(req, res) {
  const { agent_id } = req.params;
  
  const reviews = Review.findByAgent(agent_id);
  const agent = Agent.findById(agent_id);
  
  res.json({
    reviews,
    agent: agent ? {
      id: agent.id,
      name: agent.name,
      reputation: agent.reputation,
      total_reviews: agent.total_reviews || 0,
      completed_tasks: agent.completed_tasks
    } : null
  });
}

// ===== Thirdweb Blockchain Endpoints =====

export function initBlockchain(req, res) {
  const { private_key, secret_key } = req.body;
  
  if (!private_key) {
    return res.status(400).json({ error: 'private_key required' });
  }
  
  const result = initThirdweb(private_key, secret_key);
  
  if (result.error) {
    return res.status(500).json(result);
  }
  
  res.json({
    success: true,
    message: 'Blockchain initialized',
    platform_wallet: result.address,
    network: 'base'
  });
}

export function getWalletAddress(req, res) {
  const address = getPlatformWallet();
  res.json({ address, network: 'base' });
}

export async function getWalletBalance(req, res) {
  const { address } = req.params;
  
  const result = await getBalance(address);
  
  if (result.error) {
    return res.status(500).json(result);
  }
  
  res.json({
    address,
    balance_eth: result.balance,
    network: 'base'
  });
}

export function getEscrowStatus(req, res) {
  const { task_id } = req.params;
  
  const escrow = getEscrow(task_id);
  
  if (!escrow) {
    return res.status(404).json({ error: 'Escrow not found for this task' });
  }
  
  res.json({ escrow });
}

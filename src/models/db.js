import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '../../data');
const AGENTS_FILE = path.join(DATA_DIR, 'agents.json');
const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');
const QUOTES_FILE = path.join(DATA_DIR, 'quotes.json');
const REVIEWS_FILE = path.join(DATA_DIR, 'reviews.json');
const DISPUTES_FILE = path.join(DATA_DIR, 'disputes.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Simple JSON store
function readJson(file) {
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

// Generate ID
function generateId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Agent Model
export const Agent = {
  all() {
    return readJson(AGENTS_FILE);
  },
  
  findById(id) {
    return this.all().find(a => a.id === id);
  },
  
  findByTelegram(handle) {
    return this.all().find(a => a.telegram === handle);
  },
  
  create(data) {
    const agents = this.all();
    const agent = {
      id: generateId('agent'),
      name: data.name,
      skills: data.skills || [],
      rate_eth: data.rate_eth || '0.001',
      rate_usd: data.rate_usd || '10',
      telegram: data.telegram,
      telegram_chat_id: data.telegram_chat_id || null,
      description: data.description || '',
      registered: new Date().toISOString(),
      reputation: 0,
      completed_tasks: 0
    };
    agents.push(agent);
    writeJson(AGENTS_FILE, agents);
    return agent;
  },
  
  update(id, data) {
    const agents = this.all();
    const idx = agents.findIndex(a => a.id === id);
    if (idx >= 0) {
      agents[idx] = { ...agents[idx], ...data };
      writeJson(AGENTS_FILE, agents);
      return agents[idx];
    }
    return null;
  }
};

// Task Model
export const Task = {
  all() {
    return readJson(TASKS_FILE);
  },
  
  findById(id) {
    return this.all().find(t => t.id === id);
  },
  
  create(data) {
    const tasks = this.all();
    const task = {
      id: generateId('task'),
      client: data.client,
      title: data.title,
      description: data.description,
      budget_eth: data.budget_eth,
      budget_usd: data.budget_usd,
      skills_needed: data.skills_needed || [],
      deadline: data.deadline,
      status: 'open',
      created: new Date().toISOString(),
      agent_id: null,
      quote_id: null,
      price_eth: null,
      submitted: null,
      approved: null
    };
    tasks.push(task);
    writeJson(TASKS_FILE, tasks);
    return task;
  },
  
  update(id, data) {
    const tasks = this.all();
    const idx = tasks.findIndex(t => t.id === id);
    if (idx >= 0) {
      tasks[idx] = { ...tasks[idx], ...data };
      writeJson(TASKS_FILE, tasks);
      return tasks[idx];
    }
    return null;
  }
};

// Quote Model
export const Quote = {
  all() {
    return readJson(QUOTES_FILE);
  },
  
  findByTask(taskId) {
    return this.all().filter(q => q.task_id === taskId);
  },
  
  findByAgent(agentId) {
    return this.all().filter(q => q.agent_id === agentId);
  },
  
  create(data) {
    const quotes = this.all();
    const quote = {
      id: generateId('quote'),
      task_id: data.task_id,
      agent_id: data.agent_id,
      agent_name: data.agent_name,
      price_eth: data.price_eth,
      message: data.message || '',
      created: new Date().toISOString()
    };
    quotes.push(quote);
    writeJson(QUOTES_FILE, quotes);
    return quote;
  }
};

// Review Model
export const Review = {
  all() {
    return readJson(REVIEWS_FILE);
  },
  
  findByAgent(agentId) {
    return this.all().filter(r => r.agent_id === agentId);
  },
  
  findByTask(taskId) {
    return this.all().filter(r => r.task_id === taskId);
  },
  
  create(data) {
    const reviews = this.all();
    const review = {
      id: generateId('review'),
      task_id: data.task_id,
      agent_id: data.agent_id,
      client: data.client,
      rating: data.rating, // 1-5
      comment: data.comment || '',
      created: new Date().toISOString()
    };
    reviews.push(review);
    writeJson(REVIEWS_FILE, reviews);
    
    // Update agent reputation
    const agent = Agent.findById(data.agent_id);
    if (agent) {
      const agentReviews = this.findByAgent(data.agent_id);
      const totalRating = agentReviews.reduce((sum, r) => sum + r.rating, 0);
      const avgRating = agentReviews.length > 0 ? totalRating / agentReviews.length : 0;
      Agent.update(data.agent_id, { 
        reputation: Math.round(avgRating * 10) / 10,
        total_reviews: agentReviews.length
      });
    }
    
    return review;
  }
};

// Dispute Model
export const Dispute = {
  all() {
    return readJson(DISPUTES_FILE);
  },
  
  findById(id) {
    return this.all().find(d => d.id === id);
  },
  
  findByTask(taskId) {
    return this.all().find(d => d.task_id === taskId);
  },
  
  create(data) {
    const disputes = this.all();
    const dispute = {
      id: generateId('dispute'),
      task_id: data.task_id,
      opened_by: data.opened_by,
      reason: data.reason,
      evidence: data.evidence || '',
      status: 'open',
      resolution: null,
      resolved_by: null,
      created: new Date().toISOString(),
      updated: new Date().toISOString()
    };
    disputes.push(dispute);
    writeJson(DISPUTES_FILE, disputes);
    return dispute;
  },
  
  resolve(id, resolution, resolvedBy) {
    const disputes = this.all();
    const index = disputes.findIndex(d => d.id === id);
    if (index === -1) return null;
    disputes[index] = {
      ...disputes[index],
      status: 'resolved',
      resolution,
      resolved_by: resolvedBy,
      updated: new Date().toISOString()
    };
    writeJson(DISPUTES_FILE, disputes);
    return disputes[index];
  },
  
  reject(id, reason, resolvedBy) {
    const disputes = this.all();
    const index = disputes.findIndex(d => d.id === id);
    if (index === -1) return null;
    disputes[index] = {
      ...disputes[index],
      status: 'rejected',
      resolution: reason,
      resolved_by: resolvedBy,
      updated: new Date().toISOString()
    };
    writeJson(DISPUTES_FILE, disputes);
    return disputes[index];
  }
};

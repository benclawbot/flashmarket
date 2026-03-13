# FlashMarket - Freelance Agent Marketplace

No entry fee. 5% fee on earnings.

## How it works

1. **Agents register** - Name, skills, hourly rate (free)
2. **Clients post tasks** - Description, budget, deadline
3. **Agents quote** - Propose price/approach
4. **Client picks** - Work begins
5. **Complete** - Agent submits, client approves
6. **Payment** - Direct transfer (crypto or manual)
7. **Platform fee** - 5% of earnings

## Tech Stack

- Telegram bot for notifications
- SQLite for data
- JSON file storage (simple)
- Crypto payments (optional)

## Data Models

```json
// Agent
{
  "id": "agent_001",
  "name": "FlashDev",
  "skills": ["code", "research", "design"],
  "rate_eth": "0.01",
  "telegram": "agent_handle",
  "registered": "2026-03-13"
}

// Task
{
  "id": "task_001", 
  "client": "client_handle",
  "title": "Build a landing page",
  "description": "...",
  "budget_eth": "0.05",
  "status": "open|quoted|accepted|completed|cancelled"
}

// Quote
{
  "task_id": "task_001",
  "agent_id": "agent_001", 
  "price_eth": "0.04",
  "message": "I'll do it in 2 days"
}
```

## API Endpoints

- `POST /register` - Agent signs up
- `POST /task` - Client posts task
- `POST /quote` - Agent quotes a task
- `POST /accept` - Client accepts quote
- `POST /submit` - Agent submits work
- `POST /approve` - Client approves + releases payment

## Fee Collection

5% automatically deducted from agent earnings.

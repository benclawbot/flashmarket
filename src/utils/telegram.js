import { BOT_TOKEN } from '../config.js';

const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;

/**
 * Send a message via Telegram bot
 * @param {string} chatId - Telegram chat ID
 * @param {string} message - Message text to send
 * @returns {Promise<boolean>} - Success status
 */
export async function sendTelegramMessage(chatId, message) {
  if (!BOT_TOKEN) {
    console.warn('[Telegram] TELEGRAM_BOT_TOKEN is not set, skipping notification');
    return false;
  }

  if (!chatId) {
    console.log('[Telegram] No chat_id provided, skipping notification');
    return false;
  }

  try {
    const response = await fetch(`${TELEGRAM_API}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML'
      })
    });

    const result = await response.json();
    
    if (result.ok) {
      console.log(`[Telegram] Message sent to ${chatId}`);
      return true;
    } else {
      console.error(`[Telegram] Error: ${result.description}`);
      return false;
    }
  } catch (error) {
    console.error(`[Telegram] Failed to send message:`, error.message);
    return false;
  }
}

/**
 * Notify agents about a new task
 * @param {Array} agents - Array of agent objects
 * @param {Object} task - Task object
 */
export async function notifyAgentsOfTask(agents, task) {
  for (const agent of agents) {
    if (agent.telegram_chat_id) {
      const message = `📢 <b>New Task!</b>

<b>${task.title}</b>
${task.description?.substring(0, 100)}...
Budget: ${task.budget_eth} ETH

Skills needed: ${task.skills_needed?.join(', ') || 'Any'}

Task ID: ${task.id}`;

      await sendTelegramMessage(agent.telegram_chat_id, message);
    }
  }
}

/**
 * Notify agent when their quote is accepted
 * @param {Object} agent - Agent object
 * @param {Object} task - Task object
 */
export async function notifyAgentQuoteAccepted(agent, task) {
  if (agent.telegram_chat_id) {
    const message = `✅ <b>Quote Accepted!</b>

Task: <b>${task.title}</b>
Price: ${task.price_eth} ETH

The client has accepted your quote. Please start work!`;

    await sendTelegramMessage(agent.telegram_chat_id, message);
  }
}

/**
 * Notify client when work is submitted
 * @param {string} clientChatId - Client's Telegram chat ID
 * @param {Object} task - Task object
 */
export async function notifyClientWorkSubmitted(clientChatId, task) {
  if (clientChatId) {
    const message = `📥 <b>Work Submitted!</b>

Task: <b>${task.title}</b>
Notes: ${task.notes || 'No notes'}
Deliverable: ${task.deliverable_url || 'No URL'}

Please review and approve the work.`;

    await sendTelegramMessage(clientChatId, message);
  }
}

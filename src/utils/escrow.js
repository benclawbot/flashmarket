// Escrow system for FlashMarket
// Simple escrow - in production, use proper smart contracts
// For now, we track escrow state in memory

const escrowStore = new Map();

export function createEscrow(taskId, client, agent, amountEth) {
  const escrow = {
    id: `escrow_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    task_id: taskId,
    client,
    agent,
    amount_eth: amountEth,
    status: 'held',
    created: new Date().toISOString()
  };
  escrowStore.set(escrow.id, escrow);
  return escrow;
}

export function getEscrow(taskId) {
  for (const escrow of escrowStore.values()) {
    if (escrow.task_id === taskId) return escrow;
  }
  return null;
}

export function releaseEscrow(taskId) {
  const escrow = getEscrow(taskId);
  if (!escrow) return null;
  if (escrow.status !== 'held') return null;
  
  escrow.status = 'released';
  escrow.released = new Date().toISOString();
  escrowStore.set(escrow.id, escrow);
  
  return escrow;
}

export function refundEscrow(taskId) {
  const escrow = getEscrow(taskId);
  if (!escrow) return null;
  if (escrow.status !== 'held') return null;
  
  escrow.status = 'refunded';
  escrowStore.set(escrow.id, escrow);
  
  return escrow;
}

// Simulate payment (in production, use actual blockchain)
export function getBalance(address) {
  // Return simulated balance
  return "0.0";
}

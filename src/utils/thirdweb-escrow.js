// Thirdweb Escrow System for FlashMarket
// Real ETH payments on Base chain via Thirdweb SDK

import { ThirdwebSDK } from "@thirdweb-dev/sdk";
import { ethers } from "ethers";
import { FEE_PERCENT, RPC_URL, PLATFORM_WALLET, THIRDWEB_SECRET_KEY } from '../config.js';

// Base chain configuration
const BASE_CHAIN_ID = 8453; // Base mainnet

// Platform wallet for escrow - must be configured with private key
let platformWallet = null;
let sdk = null;

// In-memory escrow state (persisted via task state in production)
const escrowStore = new Map();

// Initialize Thirdweb SDK with platform wallet
export function initThirdweb(privateKey, secretKey) {
  try {
    // Use the private key to create a signer
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    platformWallet = new ethers.Wallet(privateKey, provider);
    
    // Initialize Thirdweb SDK with the signer
    sdk = new ThirdwebSDK(BASE_CHAIN_ID, {
      secretKey: secretKey,
      signer: platformWallet
    });
    
    console.log(`Thirdweb SDK initialized. Platform wallet: ${platformWallet.address}`);
    return { success: true, address: platformWallet.address };
  } catch (error) {
    console.error('Failed to initialize Thirdweb:', error.message);
    return { error: error.message };
  }
}

export function getSDK() {
  return sdk;
}

export function getPlatformWallet() {
  return platformWallet?.address || PLATFORM_WALLET;
}

// Generate new wallet for user (for testing or temp wallets)
export function generateWallet() {
  const wallet = ethers.Wallet.createRandom();
  return {
    address: wallet.address,
    privateKey: wallet.privateKey,
    mnemonic: wallet.mnemonic?.phrase
  };
}

// Connect to existing wallet
export function connectWallet(privateKey) {
  try {
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const wallet = new ethers.Wallet(privateKey, provider);
    return {
      address: wallet.address,
      connected: true
    };
  } catch (error) {
    return { error: error.message };
  }
}

// Get native token balance
export async function getBalance(address) {
  if (!sdk) return { error: "SDK not initialized" };
  
  try {
    const balance = await sdk.getBalance(address);
    return {
      balance: ethers.formatEther(balance),
      formatted: balance.toString()
    };
  } catch (error) {
    return { error: error.message };
  }
}

// Create escrow - client deposits funds into platform wallet
export async function createEscrow(taskId, clientAddress, agentAddress, amountEth) {
  if (!platformWallet) {
    return { error: "Platform wallet not initialized. Call initThirdweb first." };
  }

  try {
    const amountWei = ethers.parseEther(amountEth.toString());
    const feeWei = (amountWei * BigInt(FEE_PERCENT)) / BigInt(100);
    const agentAmountWei = amountWei - feeWei;

    // Create escrow record
    const escrow = {
      id: `escrow_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      task_id: taskId,
      client: clientAddress,
      agent: agentAddress,
      amount_eth: amountEth,
      amount_wei: amountWei.toString(),
      fee_eth: ethers.formatEther(feeWei),
      fee_wei: feeWei.toString(),
      agent_eth: ethers.formatEther(agentAmountWei),
      agent_wei: agentAmountWei.toString(),
      status: "pending_deposit",
      created: new Date().toISOString(),
      chain_id: BASE_CHAIN_ID,
      platform_wallet: platformWallet.address
    };

    escrowStore.set(escrow.id, escrow);
    
    // Return escrow info with deposit instructions
    return {
      success: true,
      escrow,
      deposit: {
        to: platformWallet.address,
        amount_eth: amountEth,
        amount_wei: amountWei.toString(),
        network: "base",
        chain_id: BASE_CHAIN_ID,
        explorer: "https://basescan.org",
        note: `FlashMarket Escrow: Task ${taskId}`
      },
      message: `Deposit ${amountEth} ETH to ${platformWallet.address} to fund escrow. 5% platform fee will be deducted on release.`
    };
  } catch (error) {
    return { error: error.message };
  }
}

// Confirm deposit - called when client confirms they've sent ETH
export async function confirmDeposit(taskId) {
  const escrow = getEscrow(taskId);
  if (!escrow) return { error: "Escrow not found" };
  if (escrow.status !== "pending_deposit") return { error: "Escrow not pending deposit" };

  try {
    // Verify funds received
    const balance = await getBalance(platformWallet.address);
    const escrowAmount = BigInt(escrow.amount_wei);
    
    // Check platform wallet balance
    if (BigInt(balance.formatted) < escrowAmount) {
      return { 
        error: "Funds not received yet",
        expected: escrow.amount_eth,
        received: balance.balance
      };
    }

    escrow.status = "held";
    escrow.deposited = new Date().toISOString();
    escrowStore.set(escrow.id, escrow);

    return {
      success: true,
      escrow,
      message: `Escrow funded with ${escrow.amount_eth} ETH. Agent will be paid on task completion.`
    };
  } catch (error) {
    return { error: error.message };
  }
}

// Get escrow by task ID
export function getEscrow(taskId) {
  for (const escrow of escrowStore.values()) {
    if (escrow.task_id === taskId) return escrow;
  }
  return null;
}

// Release escrow - pay agent (minus fee) via real blockchain transfer
export async function releaseEscrow(taskId) {
  const escrow = getEscrow(taskId);
  if (!escrow) return { error: "Escrow not found" };
  if (escrow.status !== "held") return { error: "Escrow not in held status" };

  if (!platformWallet) {
    return { error: "Platform wallet not initialized" };
  }

  try {
    const agentAmountWei = BigInt(escrow.agent_wei);
    const feeWei = BigInt(escrow.fee_wei);

    // Get current nonce
    const nonce = await platformWallet.getNonce();
    
    // Create transaction to transfer to agent (minus fee)
    const tx = await platformWallet.sendTransaction({
      to: escrow.agent,
      value: agentAmountWei,
      nonce: nonce
    });
    
    const receipt = await tx.wait();
    
    // If there's a fee wallet configured, transfer the fee
    let feeTx = null;
    if (PLATFORM_WALLET && PLATFORM_WALLET !== platformWallet.address) {
      const feeNonce = await platformWallet.getNonce();
      feeTx = await platformWallet.sendTransaction({
        to: PLATFORM_WALLET,
        value: feeWei,
        nonce: feeNonce
      });
      await feeTx.wait();
    }

    // Update escrow status
    escrow.status = "released";
    escrow.released = new Date().toISOString();
    escrow.tx_hash = receipt.hash;
    escrowStore.set(escrow.id, escrow);

    return {
      success: true,
      escrow,
      transfer: {
        to: escrow.agent,
        amount_eth: escrow.agent_eth,
        amount_wei: escrow.agent_wei,
        fee_eth: escrow.fee_eth,
        network: "base",
        tx_hash: receipt.hash,
        explorer: `https://basescan.org/tx/${receipt.hash}`
      },
      message: `Released ${escrow.agent_eth} ETH to agent. ${escrow.fee_eth} ETH platform fee.`
    };
  } catch (error) {
    return { error: error.message, details: error.reason };
  }
}

// Refund escrow - return funds to client via real blockchain transfer
export async function refundEscrow(taskId) {
  const escrow = getEscrow(taskId);
  if (!escrow) return { error: "Escrow not found" };
  if (escrow.status !== "held" && escrow.status !== "pending_deposit") {
    return { error: "Cannot refund - escrow not in held status" };
  }

  if (!platformWallet) {
    return { error: "Platform wallet not initialized" };
  }

  try {
    const refundAmountWei = BigInt(escrow.amount_wei);
    
    // Check if we have enough balance
    const balance = await getBalance(platformWallet.address);
    if (BigInt(balance.formatted) < refundAmountWei) {
      return { error: "Insufficient balance to refund" };
    }

    // Send refund to client
    const nonce = await platformWallet.getNonce();
    const tx = await platformWallet.sendTransaction({
      to: escrow.client,
      value: refundAmountWei,
      nonce: nonce
    });
    
    const receipt = await tx.wait();

    // Update escrow status
    escrow.status = "refunded";
    escrow.refunded = new Date().toISOString();
    escrow.refund_tx_hash = receipt.hash;
    escrowStore.set(escrow.id, escrow);

    return {
      success: true,
      escrow,
      refund: {
        to: escrow.client,
        amount_eth: escrow.amount_eth,
        amount_wei: escrow.amount_wei,
        network: "base",
        tx_hash: receipt.hash,
        explorer: `https://basescan.org/tx/${receipt.hash}`
      },
      message: `Refunded ${escrow.amount_eth} ETH to client.`
    };
  } catch (error) {
    return { error: error.message };
  }
}

// Get all escrows for an address
export function getEscrowsByAddress(address) {
  const results = [];
  for (const escrow of escrowStore.values()) {
    if (escrow.client === address || escrow.agent === address) {
      results.push(escrow);
    }
  }
  return results;
}

// Verify wallet connection
export async function verifyConnection(address) {
  if (!sdk) return { connected: false, error: "SDK not initialized" };
  
  try {
    const balance = await getBalance(address);
    return {
      connected: true,
      address,
      balance: balance.balance,
      network: "base",
      chain_id: BASE_CHAIN_ID
    };
  } catch (error) {
    return { connected: false, error: error.message };
  }
}

// Export constants
export const CHAIN_ID = BASE_CHAIN_ID;
export const NETWORK_NAME = "base";
export { FEE_PERCENT };

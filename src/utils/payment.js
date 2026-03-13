// Thirdweb payment integration for FlashMarket
// Real on-chain payments with gas sponsorship

import { ThirdwebSDK } from "thirdweb";
import { Base } from "thirdweb/chains";

// Initialize SDK with your private key (SECURE THIS!)
const PRIVATE_KEY = process.env.THIRDWEB_PRIVATE_KEY;
const CLIENT_ID = process.env.THIRDWEB_CLIENT_ID;
const CLIENT_SECRET = process.env.THIRDWEB_CLIENT_SECRET;

let sdk = null;

export async function initPayment() {
  if (!PRIVATE_KEY || !CLIENT_ID) {
    console.log("Thirdweb not configured - using mock payments");
    return false;
  }
  
  try {
    sdk = ThirdwebSDK.fromPrivateKey(PRIVATE_KEY, Base, {
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
    });
    console.log("Thirdweb initialized on Base");
    return true;
  } catch (e) {
    console.error("Thirdweb init failed:", e.message);
    return false;
  }
}

// Get marketplace wallet address
export function getMarketplaceWallet() {
  if (!sdk) return null;
  return sdk.getWallet()?.address;
}

// Deposit funds (client sends to escrow)
export async function getDepositAddress() {
  if (!sdk) return "0xMOCK_ESCROW_ADDRESS";
  
  // In production, generate a unique deposit address per task
  const wallet = sdk.getWallet();
  return wallet?.address;
}

// Check balance
export async function getBalance(address) {
  if (!sdk) return "0";
  
  try {
    const balance = await sdk.getBalance(address);
    return balance.displayValue;
  } catch {
    return "0";
  }
}

// Release payment to agent
export async function releasePayment(toAddress, amountEth) {
  if (!sdk) {
    console.log(`[MOCK] Released ${amountEth} to ${toAddress}`);
    return true;
  }
  
  try {
    // Send native ETH
    const tx = await sdk.transfer(toAddress, amountEth);
    await tx.wait();
    console.log(`Released ${amountEth} ETH to ${toAddress}`);
    return true;
  } catch (e) {
    console.error("Payment failed:", e.message);
    return false;
  }
}

// Get payment status for a task
export async function getPaymentStatus(taskId) {
  // In production, query blockchain or database
  return { status: "pending", txHash: null };
}

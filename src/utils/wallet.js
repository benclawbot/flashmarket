// Wallet utilities for FlashMarket
import { ethers } from 'ethers';

const walletCache = new Map();

// Generate new wallet
export function generateWallet() {
  const wallet = ethers.Wallet.createRandom();
  return {
    address: wallet.address,
    privateKey: wallet.privateKey // In production, encrypt this!
  };
}

// Get cached wallet or create new
export function getWallet(id) {
  if (!walletCache.has(id)) {
    walletCache.set(id, generateWallet());
  }
  return walletCache.get(id);
}

// Sign message
export function signMessage(privateKey, message) {
  const wallet = new ethers.Wallet(privateKey);
  return wallet.signMessage(message);
}

// FlashMarket config
export const FEE_PERCENT = 5;
export const MAX_REQUEST_SIZE = '10kb';
export const RATE_LIMIT_MAX = 50;
export const RATE_LIMIT_WINDOW = 60000;

// Telegram Bot Configuration
export const BOT_TOKEN = '8669886563:AAGuBoIGVA-_hTrY6yIRDuHGN2ZoAz1Kq04';

// Thirdweb / Blockchain Configuration
export const CHAIN_ID = 8453; // Base mainnet
export const CHAIN_NAME = 'base';
export const RPC_URL = process.env.RPC_URL || 'https://base-mainnet.public.blastapi.io';
export const PLATFORM_WALLET = process.env.PLATFORM_WALLET || '';
export const THIRDWEB_SECRET_KEY = process.env.THIRDWEB_SECRET_KEY || '';

// Export network info
export const NETWORK = {
  chainId: CHAIN_ID,
  chainName: CHAIN_NAME,
  rpc: RPC_URL,
  explorer: 'https://basescan.org'
};

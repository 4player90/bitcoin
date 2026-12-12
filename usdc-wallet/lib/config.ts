import { arbitrum } from 'viem/chains'

// Arbitrum One MAINNET: everything here moves real USDC.
export const CHAIN = arbitrum

// Native USDC issued by Circle on Arbitrum One
export const USDC_ADDRESS = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831' as const

// Circle Paymaster (v0.7) on Arbitrum One
export const PAYMASTER_ADDRESS = '0x6C973eBe80dCD8660841D4356bf15c32460271C9' as const

export const BUNDLER_URL = `https://public.pimlico.io/v2/${CHAIN.id}/rpc`

// Optional private RPC (e.g. Alchemy/Infura) if the public one is rate limited
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || undefined

export const EXPLORER_TX_URL = 'https://arbiscan.io/tx/'

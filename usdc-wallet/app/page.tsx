'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Loader2 } from 'lucide-react'
import { createPublicClient, http, formatUnits, parseUnits, isAddress } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { toEcdsaKernelSmartAccount } from 'permissionless/accounts'
import { tokenAbi } from '@/lib/permit-helpers'
import { transferUSDC } from '@/lib/transfer-service'
import { CHAIN, USDC_ADDRESS, RPC_URL, EXPLORER_TX_URL } from '@/lib/config'

const PRIVATE_KEY_PATTERN = /^0x[0-9a-fA-F]{64}$/

export default function SmartWallet() {
  const [loading, setLoading] = useState(false)
  const [account, setAccount] = useState<any>(null)
  const [keyInput, setKeyInput] = useState('')
  const [generatedKey, setGeneratedKey] = useState('')
  const [keySaved, setKeySaved] = useState(false)
  const [recipientAddress, setRecipientAddress] = useState('')
  const [amount, setAmount] = useState('')
  const [status, setStatus] = useState('')
  const [usdcBalance, setUsdcBalance] = useState<string>('0.00')

  useEffect(() => {
    const fetchBalance = async () => {
      if (!account?.address) return

      try {
        const client = createPublicClient({
          chain: CHAIN,
          transport: http(RPC_URL),
        })

        const balance = await client.readContract({
          address: USDC_ADDRESS,
          abi: tokenAbi,
          functionName: 'balanceOf',
          args: [account.address],
        })

        setUsdcBalance(Number(formatUnits(balance as bigint, 6)).toFixed(2))
      } catch {
        // keep the last known balance if the RPC hiccups
      }
    }

    fetchBalance()
    // Poll every 10 seconds
    const interval = setInterval(fetchBalance, 10000)
    return () => clearInterval(interval)
  }, [account?.address])

  const generateKey = () => {
    const key = generatePrivateKey()
    setGeneratedKey(key)
    setKeyInput(key)
    setKeySaved(false)
  }

  const connectAccount = async () => {
    try {
      setLoading(true)
      setStatus('Connecting smart account...')

      const privateKey = keyInput.trim()
      if (!PRIVATE_KEY_PATTERN.test(privateKey)) {
        throw new Error('That is not a valid private key. It should start with 0x and have 64 more characters.')
      }
      if (generatedKey && privateKey === generatedKey && !keySaved) {
        throw new Error('Please save the new key somewhere safe and tick the box first.')
      }

      const client = createPublicClient({
        chain: CHAIN,
        transport: http(RPC_URL),
      })

      const owner = privateKeyToAccount(privateKey as `0x${string}`)

      const smartAccount = await toEcdsaKernelSmartAccount({
        client,
        owners: [owner],
        version: '0.3.1',
      })

      setAccount({
        address: smartAccount.address,
        owner: owner.address,
        privateKey,
      })
      setKeyInput('')
      setGeneratedKey('')

      setStatus('Smart account connected.')
    } catch (error) {
      setStatus('Error: ' + (error as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const transfer = async () => {
    try {
      setLoading(true)
      setStatus('Checking details...')

      if (!isAddress(recipientAddress)) {
        throw new Error('The recipient address is not valid.')
      }
      if (!/^\d+(\.\d{1,6})?$/.test(amount) || Number(amount) <= 0) {
        throw new Error('Enter an amount greater than 0, with at most 6 decimals.')
      }

      // Exact USDC amount (6 decimals), no floating point
      const amountInUnits = parseUnits(amount, 6)

      const client = createPublicClient({
        chain: CHAIN,
        transport: http(RPC_URL),
      })

      const balance = (await client.readContract({
        address: USDC_ADDRESS,
        abi: tokenAbi,
        functionName: 'balanceOf',
        args: [account.address],
      })) as bigint

      // Keep 2 USDC in the wallet to pay the network fee
      const gasBuffer = BigInt(2_000_000)

      if (balance < amountInUnits + gasBuffer) {
        const currentBalance = Number(formatUnits(balance, 6))
        const availableForTransfer = Math.max(0, currentBalance - 2)

        throw new Error(
          `Insufficient balance for this transfer. ` +
            `\nCurrent balance: ${currentBalance} USDC` +
            `\nRequested transfer: ${amount} USDC` +
            `\nGas buffer needed: 2 USDC` +
            `\nMaximum you can transfer: ${availableForTransfer.toFixed(2)} USDC`
        )
      }

      const confirmed = window.confirm(
        `MAINNET: this sends REAL money on Arbitrum One.\n\n` +
          `Send ${amount} USDC\nto ${recipientAddress}\n\n` +
          `Network fees are paid in USDC from this wallet. This cannot be undone. Continue?`
      )
      if (!confirmed) {
        setStatus('Cancelled. Nothing was sent.')
        return
      }

      setStatus('Sending... this can take a minute.')

      const receipt = await transferUSDC(account.privateKey, recipientAddress, amountInUnits)

      if (receipt.success) {
        const hash = receipt.receipt.transactionHash
        setStatus(`Transfer completed.\n${EXPLORER_TX_URL}${hash}`)
        setRecipientAddress('')
        setAmount('')
      } else {
        setStatus('Transfer failed. Please try again.')
      }
    } catch (error: any) {
      if (error.message.includes('0x65c8fd4d')) {
        setStatus('Error: Insufficient USDC balance for transfer and gas fees (need ~2 USDC for gas)')
      } else {
        setStatus(error.message)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {account && (
        <div className="fixed top-4 right-4 rounded-lg border bg-white p-3 shadow">
          <span className="text-sm font-medium">USDC Balance: </span>
          <span className="font-mono">${usdcBalance}</span>
        </div>
      )}
      <div className="container max-w-2xl mx-auto p-4">
        <Card>
          <CardHeader>
            <CardTitle>Smart Wallet Interface</CardTitle>
            <CardDescription>
              Pay network fees in USDC with Circle&apos;s USDC Paymaster.{' '}
              <span className="font-semibold text-red-600">
                Arbitrum One MAINNET: real money.
              </span>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="create" className="space-y-4">
              <TabsList>
                <TabsTrigger value="create">Connect Wallet</TabsTrigger>
                <TabsTrigger value="transfer" disabled={!account}>
                  Transfer
                </TabsTrigger>
              </TabsList>

              <TabsContent value="create" className="space-y-4">
                {!account ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="key">Owner private key</Label>
                      <Input
                        id="key"
                        type="password"
                        autoComplete="off"
                        placeholder="0x..."
                        value={keyInput}
                        onChange={(e) => {
                          setKeyInput(e.target.value)
                          setGeneratedKey('')
                        }}
                      />
                      <p className="text-sm text-gray-500">
                        Use a key you control and have backed up. It stays in this page only and is
                        never saved or sent anywhere except to sign your transactions.
                      </p>
                    </div>

                    <Button onClick={generateKey} disabled={loading} className="w-full bg-gray-200 !text-black hover:bg-gray-300">
                      Or generate a new key
                    </Button>

                    {generatedKey && (
                      <div className="space-y-2">
                        <Alert>
                          <AlertDescription className="font-mono break-all">{generatedKey}</AlertDescription>
                        </Alert>
                        <p className="text-sm font-semibold text-red-600">
                          Copy this key now and store it somewhere safe. If you lose it, any USDC sent
                          to this wallet is lost forever.
                        </p>
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={keySaved}
                            onChange={(e) => setKeySaved(e.target.checked)}
                          />
                          I have saved this key
                        </label>
                      </div>
                    )}

                    <Button onClick={connectAccount} disabled={loading || !keyInput} className="w-full">
                      {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Connect Smart Account
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Smart Wallet Address (send USDC here)</Label>
                      <Alert>
                        <AlertDescription className="font-mono break-all">{account.address}</AlertDescription>
                      </Alert>
                      <p className="text-sm font-semibold text-red-600">
                        Only send USDC on the Arbitrum One network to this address. Other networks will
                        not arrive.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label>Owner Address</Label>
                      <Alert>
                        <AlertDescription className="font-mono break-all">{account.owner}</AlertDescription>
                      </Alert>
                    </div>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="transfer" className="space-y-4">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="recipient">Recipient Address</Label>
                    <Input
                      id="recipient"
                      placeholder="0x..."
                      value={recipientAddress}
                      onChange={(e) => setRecipientAddress(e.target.value.trim())}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="amount">Amount (USDC)</Label>
                    <Input
                      id="amount"
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value.trim())}
                    />
                  </div>
                  <Button
                    onClick={transfer}
                    disabled={loading || !recipientAddress || !amount}
                    className="w-full"
                  >
                    {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Transfer USDC
                  </Button>
                </div>
              </TabsContent>
            </Tabs>

            {status && (
              <Alert className="mt-4">
                <AlertDescription>{status}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

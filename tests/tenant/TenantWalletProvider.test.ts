import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import bs58check from 'bs58check'
import { privateKeyToAccount } from 'viem/accounts'

import { TenantWalletProvider } from '../../src/tenant/TenantWalletProvider.js'

const TEST_PRIVATE_KEY = '0000000000000000000000000000000000000000000000000000000000000001'
const TEST_ADDRESS = deriveTronAddress(TEST_PRIVATE_KEY)
const TEST_ADDRESS_HEX = deriveTronAddressHex(TEST_PRIVATE_KEY)

vi.mock('tronweb', () => {
  const MockTronWeb = {
    createAccount: vi.fn(async () => ({
      privateKey: TEST_PRIVATE_KEY,
      address: {
        base58: TEST_ADDRESS,
      },
    })),
    address: {
      toHex: vi.fn((address: string) => {
        if (address === TEST_ADDRESS) {
          return TEST_ADDRESS_HEX
        }
        throw new Error(`Unexpected address: ${address}`)
      }),
    },
  }

  return {
    default: MockTronWeb,
    TronWeb: MockTronWeb,
  }
})

describe('TenantWalletProvider', () => {
  const createdDirs: string[] = []

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    for (const dir of createdDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  function createProvider() {
    const walletDir = mkdtempSync(join(tmpdir(), 'tenant-wallet-'))
    createdDirs.push(walletDir)

    return {
      walletDir,
      provider: new TenantWalletProvider({
        tenantId: 'tenant-1',
        walletDir,
        masterPassword: 'Str0ng!Passw0rd',
      }),
    }
  }

  it('creates wallets_config.json and master.json during initialization', () => {
    const { walletDir, provider } = createProvider()

    provider.ensureInitialized()

    expect(existsSync(join(walletDir, 'wallets_config.json'))).toBe(true)
    expect(existsSync(join(walletDir, 'master.json'))).toBe(true)
  })

  it('creates and reopens the tenant primary wallet', async () => {
    const { walletDir, provider } = createProvider()

    const created = await provider.createPrimaryTronWallet()

    expect(created.walletId).toBe('primary')
    expect(created.address).toBe(TEST_ADDRESS)
    expect(created.addressHex).toBe(TEST_ADDRESS_HEX.toLowerCase())
    expect(created.privateKey).toBe(TEST_PRIVATE_KEY)

    const summary = await provider.getPrimarySummary()
    expect(summary).toEqual({
      walletId: 'primary',
      address: TEST_ADDRESS,
      addressHex: TEST_ADDRESS_HEX.toLowerCase(),
      walletDir,
    })

    const reopened = new TenantWalletProvider({
      tenantId: 'tenant-1',
      walletDir,
      masterPassword: 'Str0ng!Passw0rd',
    })

    await expect(reopened.getPrimarySummary()).resolves.toEqual(summary)
  })

  it('enforces one wallet per tenant', async () => {
    const { provider } = createProvider()

    await provider.createPrimaryTronWallet()

    await expect(provider.createPrimaryTronWallet()).rejects.toThrow("Wallet 'primary' already exists")
  })

  it('does not write runtime_secrets.json', async () => {
    const { walletDir, provider } = createProvider()

    await provider.createPrimaryTronWallet()

    expect(existsSync(join(walletDir, 'runtime_secrets.json'))).toBe(false)
  })

  it('persists local_secure wallet topology under primary', async () => {
    const { walletDir, provider } = createProvider()

    await provider.createPrimaryTronWallet()

    const stored = JSON.parse(readFileSync(join(walletDir, 'wallets_config.json'), 'utf-8')) as {
      active_wallet: string | null
      wallets: Record<string, { type: string; params: { secret_ref: string } }>
    }

    expect(stored.active_wallet).toBe('primary')
    expect(stored.wallets.primary.type).toBe('local_secure')
    expect(typeof stored.wallets.primary.params.secret_ref).toBe('string')
    expect(stored.wallets.primary.params.secret_ref.length).toBeGreaterThan(0)
  })
})

function deriveTronAddress(privateKeyHex: string): string {
  const account = privateKeyToAccount(`0x${privateKeyHex}` as `0x${string}`)
  const ethAddressBytes = Buffer.from(account.address.slice(2), 'hex')
  return bs58check.encode(Buffer.concat([Buffer.from([0x41]), ethAddressBytes]))
}

function deriveTronAddressHex(privateKeyHex: string): string {
  const account = privateKeyToAccount(`0x${privateKeyHex}` as `0x${string}`)
  return `41${account.address.slice(2)}`.toLowerCase()
}

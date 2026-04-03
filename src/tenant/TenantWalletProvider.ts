import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

import { TronWeb } from 'tronweb'

import type { Wallet } from '../core/base.js'
import { ConfigWalletProvider } from '../core/providers/index.js'
import { SecureKVStore } from '../local/kv-store.js'
import { loadLocalSecret } from '../local/secret-loader.js'
import { decodePrivateKey } from '../core/utils/keys.js'

const PRIMARY_WALLET_ID = 'primary' as const
const MASTER_KEYSTORE_FILENAME = 'master.json'

export interface TenantWalletConfig {
  tenantId: string
  walletDir: string
  masterPassword: string
  network?: string
}

export interface TenantWalletSummary {
  walletId: typeof PRIMARY_WALLET_ID
  address: string
  addressHex: string
  walletDir: string
}

export interface CreatedTenantWallet extends TenantWalletSummary {
  privateKey: string
}

export class TenantWalletProvider {
  public readonly tenantId: string

  private readonly provider: ConfigWalletProvider
  private readonly walletDir: string
  private readonly masterPassword: string
  private readonly network: string

  constructor(config: TenantWalletConfig) {
    this.tenantId = config.tenantId
    this.walletDir = config.walletDir
    this.masterPassword = config.masterPassword
    this.network = config.network ?? 'tron'
    this.provider = new ConfigWalletProvider(this.walletDir, this.masterPassword, {
      network: this.network,
      secretLoader: loadLocalSecret,
    })
  }

  ensureInitialized(): void {
    this.provider.ensureStorage()

    const masterPath = join(this.walletDir, MASTER_KEYSTORE_FILENAME)
    if (!existsSync(masterPath)) {
      const kvStore = new SecureKVStore(this.walletDir, this.masterPassword)
      kvStore.initMaster()
    }
  }

  hasPrimaryWallet(): boolean {
    return this.provider.listWallets().some(([walletId]) => walletId === PRIMARY_WALLET_ID)
  }

  getProvider(): ConfigWalletProvider {
    return this.provider
  }

  async getPrimaryWallet(): Promise<Wallet> {
    this.ensureInitialized()
    return this.provider.getWallet(PRIMARY_WALLET_ID, this.network)
  }

  async getPrimarySummary(): Promise<TenantWalletSummary> {
    const wallet = await this.getPrimaryWallet()
    const address = await wallet.getAddress()

    return {
      walletId: PRIMARY_WALLET_ID,
      address,
      addressHex: normalizeAddressHex(address),
      walletDir: this.walletDir,
    }
  }

  async createPrimaryTronWallet(): Promise<CreatedTenantWallet> {
    const account = await TronWeb.createAccount()
    return this.createPrimaryTronWalletFromPrivateKey(account.privateKey, account.address.base58)
  }

  async createPrimaryTronWalletFromPrivateKey(
    privateKey: string,
    expectedAddress?: string,
  ): Promise<CreatedTenantWallet> {
    this.ensureInitialized()

    if (this.hasPrimaryWallet()) {
      throw new Error(`Wallet '${PRIMARY_WALLET_ID}' already exists for tenant '${this.tenantId}'`)
    }

    const secretRef = randomUUID()

    const kvStore = new SecureKVStore(this.walletDir, this.masterPassword)
    kvStore.saveSecret(secretRef, decodePrivateKey(privateKey))

    this.provider.addWallet(PRIMARY_WALLET_ID, {
      type: 'local_secure',
      params: { secret_ref: secretRef },
    })
    this.provider.setActive(PRIMARY_WALLET_ID)

    const wallet = await this.provider.getWallet(PRIMARY_WALLET_ID, this.network)
    const address = await wallet.getAddress()

    if (expectedAddress && address !== expectedAddress) {
      throw new Error('Stored wallet address does not match generated account address')
    }

    return {
      walletId: PRIMARY_WALLET_ID,
      address,
      addressHex: normalizeAddressHex(address),
      walletDir: this.walletDir,
      privateKey,
    }
  }
}

function normalizeAddressHex(address: string): string {
  return TronWeb.address.toHex(address).toLowerCase().replace(/^0x/, '')
}

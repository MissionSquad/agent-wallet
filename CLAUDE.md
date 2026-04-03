# CLAUDE.md

This file provides guidance for working with code in this repository.

## Project Overview

`agent-wallet` is a TypeScript SDK and CLI for secure signing on TRON and EVM chains.

The project is sign-only:

- wallet creation / import
- wallet resolution
- transaction, message, and typed-data signing

Transaction building and broadcasting are handled elsewhere.

## Build & Test Commands

```bash
pnpm install
pnpm build              # Build with tsup (dual ESM/CJS)
pnpm test               # Run tests (vitest)
pnpm test:coverage      # Coverage run
pnpm lint               # tsc --noEmit && eslint src/ examples/
```

## Architecture

Provider Resolution → Signer → Signing

### Provider Resolution

Two providers are tried in order:

1. `ConfigWalletProvider`
   - file-backed encrypted wallets in `~/.agent-wallet/` or `AGENT_WALLET_DIR`
   - activated when password is available or `wallets_config.json` exists
2. `EnvWalletProvider`
   - fallback to `AGENT_WALLET_PRIVATE_KEY` or `AGENT_WALLET_MNEMONIC`

### Network Signers

- `EvmSigner`
- `TronSigner`

Both implement:

- `getAddress()`
- `signRaw()`
- `signTransaction()`
- `signMessage()`

Typed-data support is exposed through `Eip712Capable`.

### Signer Hierarchy

- `LocalSigner`
- `LocalSecureSigner`
- `RawSecretSigner`
- `PrivyAdapter`

### Storage

`local/kv-store.ts` implements encrypted local secret storage using Keystore-style files such as:

- `master.json`
- `wallets_config.json`
- `secret_<id>.json`

### Tenant Support

`src/tenant/TenantWalletProvider.ts` is the server-oriented helper for one-wallet-per-tenant managed storage.

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `AGENT_WALLET_DIR` | Wallet config directory |
| `AGENT_WALLET_PASSWORD` | Master password for encrypted wallets |
| `AGENT_WALLET_PRIVATE_KEY` | Fallback private key |
| `AGENT_WALLET_MNEMONIC` | Fallback mnemonic |
| `AGENT_WALLET_MNEMONIC_ACCOUNT_INDEX` | Derivation index |

## Validation

- TypeScript uses Zod for schema validation.
- Tests use Vitest.

## CI

GitHub Actions runs the TypeScript build, lint, test, and CLI smoke checks from the repository root.

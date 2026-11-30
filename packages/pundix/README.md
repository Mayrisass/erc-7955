# `@erc-7955/pundix` — Hardened PUNDIX Token, Transparent Proxy & Native Ethereum Withdrawal Suite

This workspace package contains the security-hardened **Pundi X Token (`PUNDIX`)** implementation, atomic EIP-1967 Transparent Proxy (`PUNDIXTokenProxy`), dedicated `PUNDIXProxyAdmin`, automated Hardhat 3 + `viem` test suite, and deployment / upgrade / native ETH & ERC-20 withdrawal scripts for **Sepolia Testnet (`chainId: 11155111`)** and **Ethereum Mainnet (`chainId: 1`)**.

> Note: The verbatim archival snapshot of the original Mainnet PUNDIX contracts and security report remains untouched in [`../../pundix/`](../../pundix/ANALYSIS.md).

---

## Configured Parameters

| Setting | Value |
|---|---|
| **Token Name** | `Pundi X Token` |
| **Token Symbol** | `PUNDIX` |
| **Decimals** | `18` |
| **Initial Supply** | `258,498,693.019069996455928086 PUNDIX` (`258498693019069996455928086` wei) |
| **Owner, Supply & ETH/ERC-20 Withdrawal Wallet** | `0xD955B7c4Dada4831B4fD0c52818433C3d975cD64` |
| **Supported Live Networks** | Ethereum Mainnet (`chainId: 1`) & Sepolia (`chainId: 11155111`) |

---

## Contract Enhancements & Security Fixes

1. **Native Ethereum Deposit & Withdrawal (`PUNDIXToken.sol` & `PUNDIXTokenProxy.sol`)**
   - `receive() external payable` and `depositETH() external payable` accept native ETH on the proxy and emit `EthReceived(sender, amount)`.
   - `withdrawAllETH()` sweeps 100% of contract ETH to `withdrawalRecipient()` (`0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`) using `AddressUpgradeable.sendValue` with `nonReentrant` and `onlyAdminRole`.
   - `withdrawETH(uint256 amount)` withdraws a partial wei amount to `0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`.
   - `withdrawETHTo(address payable to, uint256 amount)` withdraws to an explicit recipient address (`onlyAdminRole`, `nonReentrant`).
   - `setWithdrawalRecipient(address payable newRecipient)` allows `DEFAULT_ADMIN_ROLE` (`0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`) to rotate the destination wallet if ever needed.
2. **Dedicated `PUNDIXProxyAdmin` (`[F-02]` Fixed)**
   - Separates EIP-1967 proxy upgrade administration (`PUNDIXProxyAdmin`, owned by `0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`) from `ADMIN_ROLE` calls on `PUNDIXTokenProxy`, so `0xD955B7c4Dada4831B4fD0c52818433C3d975cD64` can directly invoke `withdrawAllETH()`, `withdrawETH()`, `pause()`, `blacklist()`, and `transferERCToken()` without hitting `"Cannot call fallback function from the proxy admin"`.
3. **Atomic Proxy Initialization & Locked Logic Constructor (`[F-05]` Fixed)**
   - `PUNDIXToken.constructor()` invokes `_disableInitializers()` so the standalone logic contract cannot be initialized directly.
   - `PUNDIXTokenProxy.constructor(_logic, _admin, _data)` initializes implementation, admin, and token state atomically in a single transaction.
4. **`transferAndCall` Sender Balance & Contract Check (`[F-01]` Fixed)**
   - Checks `balanceOf(_msgSender())` instead of `balanceOf(recipient)`, verifies `AddressUpgradeable.isContract(recipient)`, applies `nonReentrant`, and passes `_msgSender()` to `TokenRecipient.tokenFallback`.
5. **EIP-2612 `DOMAIN_SEPARATOR` Alignment (`[F-03]` Fixed)**
   - Initializes `__ERC20Permit_init("Pundi X Token")` so the EIP-712 domain `name` matches `ERC20.name()` (`"Pundi X Token"`).
6. **`SafeERC20Upgradeable` Rescue (`[F-04]` Fixed)**
   - `transferERCToken` and `withdrawAllERCToken` use `SafeERC20Upgradeable.safeTransfer` so non-standard ERC-20 tokens (such as Mainnet USDT) can be safely withdrawn to `0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`.
7. **Blacklist Enforcement on Approvals & Permits (`[F-06]` Fixed)**
   - `_approve` enforces `!_blacklisted[owner]`, `!_blacklisted[spender]`, and `!_blacklisted[_msgSender()]`, and batch updates are bounded by `MAX_BLACKLIST_BATCH = 200`.
8. **100% V2 Storage Layout Compatibility**
   - Preserves slots `0..404` identically (`_blacklisted` remains at slot `404`), appending `_reentrancyStatus` at slot `405` and `_withdrawalRecipient` at slot `406`.

---

## Quick Start

### 1. Compile & Run Automated Tests

```bash
# Populate WASM solc compilers (if needed in restricted network environments)
npm run setup:solc

# Compile contracts
npm run compile -w packages/pundix

# Run all Hardhat 3 + Viem tests
npm test -w packages/pundix

# Dry-run full deployment on local simulated EVM
npm run pundix:deploy:local
```

### 2. Configure Environment (Windows PowerShell, macOS & Linux)

Run the interactive setup wizard — it prompts for your private key, verifies it matches `0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`, configures default Sepolia & Mainnet RPC endpoints automatically, and writes `packages/pundix/.env` (gitignored):

```powershell
npm run pundix:configure
```

Alternatively, set environment variables directly in **Windows PowerShell** (`$env:...`, not `export`):

```powershell
$env:SEPOLIA_RPC_URL = "https://ethereum-sepolia-rpc.publicnode.com"
$env:MAINNET_RPC_URL = "https://ethereum-rpc.publicnode.com"
$env:DEPLOYER_PRIVATE_KEY = "<paste-your-real-64-hex-private-key-here>"
```

*(On macOS / Linux Bash or Zsh, use `export DEPLOYER_PRIVATE_KEY="<paste-your-real-64-hex-private-key-here>"`.)*

### 3. Deploy to Sepolia or Ethereum Mainnet

```powershell
# Deploy to Sepolia Testnet (saves manifest to packages/pundix/deployments/sepolia.json)
npm run pundix:deploy:sepolia

# Deploy to Ethereum Mainnet (saves manifest to packages/pundix/deployments/mainnet.json)
npm run pundix:deploy:mainnet
```

### 4. Withdraw Native Ethereum to `0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`

```powershell
# Sweep 100% of contract ETH balance to 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64
npm run pundix:withdraw:eth:sepolia
npm run pundix:withdraw:eth:mainnet

# Or withdraw a specific ETH amount in Windows PowerShell (e.g., 0.5 ETH)
$env:WITHDRAW_AMOUNT_ETH = "0.5"
npm run pundix:withdraw:eth:mainnet
Remove-Item Env:WITHDRAW_AMOUNT_ETH
```

### 5. Rescue ERC-20 Tokens or Inspect Live Status

```powershell
# Sweep full balance of an ERC-20 token held by the proxy to 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64
$env:TOKEN_ADDRESS = "<erc20-contract-address>"
npm run pundix:withdraw:erc20:mainnet

# Check live contract & wallet status
npm run pundix:status:sepolia
npm run pundix:status:mainnet
```

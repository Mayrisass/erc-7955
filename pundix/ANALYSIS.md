# PUNDIX Token (`0x0FD10b9899882a6f2fcb5c371E17e70FdEe00C38`) — Architecture & Security Analysis

## 1. Executive Summary & Saved Artifacts

The contract at Ethereum Mainnet address **`0x0FD10b9899882a6f2fcb5c371E17e70FdEe00C38`** is **`PUNDIXTokenProxy`**, an EIP-1967 Transparent Upgradeable Proxy delegating token logic to **`PUNDIXToken`** at **`0x2d66b3b2d210d6bc744fc3e84ac179c1bd1975bb`**.

Both the proxy and live implementation Solidity source files and ABIs have been saved into the workspace under `pundix/`:

| Workspace Path | Contract / Artifact | Details |
| :--- | :--- | :--- |
| `pundix/PUNDIXTokenProxy.sol` | Proxy Solidity Source (`0x0FD1...0C38`) | 2,151 lines · `solc v0.7.6+commit.7338295f` (optimizer: 200 runs) |
| `pundix/PUNDIXTokenProxy.abi.json` | Proxy ABI (`0x0FD1...0C38`) | 10 ABI entries (7 functions, 2 events, 1 payable `fallback`) |
| `pundix/PUNDIXToken.sol` | Live Implementation Source (`0x2d66...75bb`) | 2,189 lines · `solc v0.7.6+commit.7338295f` (optimizer: 200 runs) |
| `pundix/PUNDIXToken.abi.json` | Live Implementation ABI (`0x2d66...75bb`) | 43 ABI entries (34 functions, 9 events) |
| `pundix/PUNDIXToken.standard-input.json` | Compiler Standard JSON Input (`0x2d66...75bb`) | Exact Etherscan `solc-j` verification input |

### Key Findings at a Glance

| ID | Severity | Title | Location |
| :--- | :--- | :--- | :--- |
| **F-01** | **Medium (Functional Bug)** | `transferAndCall` checks `balanceOf(recipient)` instead of sender's balance, breaking ERC-677 callbacks to low/zero-balance contracts | `PUNDIXToken.sol:2180` |
| **F-02** | **Medium (Governance / Ops)** | Proxy Admin (`ADMIN_SLOT`) and sole Token `ADMIN_ROLE` / `DEFAULT_ADMIN_ROLE` holder are the **exact same Gnosis Safe**, causing direct admin calls (`pause`, `blacklist`, `grantRole`) to revert with `"Cannot call fallback function from the proxy admin"` | `PUNDIXTokenProxy.sol:1633` + On-chain state |
| **F-03** | **Low (Integration)** | EIP-2612 `DOMAIN_SEPARATOR` uses name `"PUNDIX"` while `ERC20.name()` is `"Pundi X Token"`, breaking standard off-chain `permit` helpers that read `token.name()` | `PUNDIXToken.sol:2111,2115` |
| **F-04** | **Low** | `transferERCToken` uses raw `IERC20Upgradeable.transfer` instead of `SafeERC20`, permanently failing on non-boolean tokens like Mainnet `USDT` | `PUNDIXToken.sol:2174` |
| **F-05** | **Low** | Logic contract (`0x2d66...75bb`) has `_initialized == false` in its own storage; no proxy takeover risk (no `selfdestruct`/`delegatecall`), but anyone can claim `ADMIN_ROLE` on the standalone logic address | On-chain `0x2d66...75bb` slot `0x0` |
| **F-06** | **Low / Design** | Blacklist blocks transfers/burns (`from`, `to`, `_msgSender()`), but allows `approve`/`permit` updates and provides no mechanism to burn/recover blacklisted funds without an upgrade; `blacklist`/`unBlacklist` loops are unbounded | `PUNDIXToken.sol:2128-2160` |
| **F-07** | **Centralization** | 3-of-5 Gnosis Safe controls zero-delay (`0s` timelock) proxy upgrades, global token `pause`, and arbitrary account `blacklist` | On-chain Governance |

---

## 2. System Architecture & Upgrade History

### 2.1 Proxy Layer (`PUNDIXTokenProxy` at `0x0FD10b9899882a6f2fcb5c371E17e70FdEe00C38`)
`PUNDIXTokenProxy` is based on OpenZeppelin's EIP-1967 Transparent Upgradeable Proxy pattern:
- **Inheritance:** `Proxy` → `BaseUpgradeabilityProxy` → (`BaseAdminUpgradeabilityProxy`, `InitializableUpgradeabilityProxy`) → `PUNDIXTokenProxy`. *(Note: `UpgradeabilityProxy` is also present in the flattened file as unused dead code.)*
- **Unstructured EIP-1967 Slots:**
  - `IMPLEMENTATION_SLOT` (`0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc` = `keccak256("eip1967.proxy.implementation") - 1`): points to **`0x2d66b3b2d210d6bc744fc3e84ac179c1bd1975bb`**.
  - `ADMIN_SLOT` (`0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103` = `keccak256("eip1967.proxy.admin") - 1`): points to **`0x31d4DfB874cf5C33D5612838Ef9D37E995794b7d`**.
- **Selector Dispatch:** Verified zero 4-byte function selector collisions (`set()`) between the 7 proxy functions and 34 implementation functions. Note that `initialize(address,address,bytes)` (`0xcf7a1d77`) and `initialize(address,bytes)` (`0xd1f57894`) on the proxy do not carry `ifAdmin`, meaning calls to those two selectors revert at `require(_implementation() == address(0))` for all callers rather than delegating.

### 2.2 Token Implementation Layer (`PUNDIXToken` at `0x2d66b3b2d210d6bc744fc3e84ac179c1bd1975bb`)
Built on OpenZeppelin Contracts Upgradeable v3.4 (`pragma solidity ^0.7.6`):
- `ERC20Upgradeable`: `"Pundi X Token"` (`PUNDIX`), 18 decimals.
- `ERC20BurnableUpgradeable`: Public `burn(uint256)` and `burnFrom(address, uint256)`. No mint function exists outside the one-time `initialize(address)` call.
- `ERC20PausableUpgradeable`: Global transfer/mint/burn freeze gated by `ADMIN_ROLE`.
- `ERC20PermitUpgradeable` + `EIP712Upgradeable`: Gasless EIP-2612 approvals (`permit`, `nonces`, `DOMAIN_SEPARATOR`).
- `AccessControlUpgradeable`: Role-based access control with `DEFAULT_ADMIN_ROLE` (`0x00`) administering `ADMIN_ROLE` (`keccak256("ADMIN_ROLE")` = `0xa49807205ce4d355092ef5a8a18f56e8913cf4a201fbe287825b095693c21775`).
- Custom extensions: `blacklist` / `unBlacklist` / `isBlacklisted`, `transferERCToken` (ERC-20 token rescue), and `transferAndCall` (`TokenRecipient.tokenFallback` callback).

### 2.3 Exact Diff Between Bundled V1 (`PUNDIXTokenProxy.sol`) and Live V2 (`PUNDIXToken.sol`)
Comparing the initial `PUNDIXToken` bundled in the proxy's verification file against the live upgraded implementation (`0x2d66...75bb`, verified 2021-03-08) shows **only the addition of address blacklisting**:
1. Appended `mapping(address => bool) private _blacklisted;` after all inherited storage variables (preserving storage layout compatibility).
2. Added `Blacklisted(address indexed account)` and `UnBlacklisted(address indexed account)` events.
3. Added `require(!_blacklisted[from])`, `require(!_blacklisted[to])`, and `require(!_blacklisted[_msgSender()])` checks in `_beforeTokenTransfer`.
4. Added `isBlacklisted(address)`, `blacklist(address[])`, and `unBlacklist(address[])`.

---

## 3. Verified Storage Layout & Live On-Chain State

### 3.1 C3 Linearized Storage Slot Map (Verified Against Mainnet Storage)
Solidity base-to-derived storage order for `PUNDIXToken`:

| Slot Range (Dec / Hex) | Contract | Variable(s) | Verified Mainnet Value (`0x0FD1...0C38`) |
| :--- | :--- | :--- | :--- |
| `0` (`0x0`) | `Initializable` | `bool _initialized` (byte 0), `bool _initializing` (byte 1) | `0x...01` (`_initialized = true`) |
| `1 – 50` | `ContextUpgradeable` | `uint256[50] __gap` | Reserved gap |
| `51` (`0x33`) | `AccessControlUpgradeable` | `mapping(bytes32 => RoleData) _roles` | `DEFAULT_ADMIN_ROLE` & `ADMIN_ROLE` -> `0x31d4DfB8...4b7d` |
| `52 – 100` | `AccessControlUpgradeable` | `uint256[49] __gap` | Reserved gap |
| `101` (`0x65`) | `ERC20Upgradeable` | `mapping(address => uint256) _balances` | Token balances |
| `102` (`0x66`) | `ERC20Upgradeable` | `mapping(address => mapping(address => uint256)) _allowances` | Token allowances |
| `103` (`0x67`) | `ERC20Upgradeable` | `uint256 _totalSupply` | `0x00d5bb7a75c7a63438baa116` (`258,386,541.099924396455928086` PUNDIX) |
| `104` (`0x68`) | `ERC20Upgradeable` | `string _name` | `"Pundi X Token"` (`0x50756e6469205820546f6b656e...1a`) |
| `105` (`0x69`) | `ERC20Upgradeable` | `string _symbol` | `"PUNDIX"` |
| `106` (`0x6a`) | `ERC20Upgradeable` | `uint8 _decimals` | `18` |
| `107 – 150` | `ERC20Upgradeable` | `uint256[44] __gap` | Reserved gap |
| `151 – 200` | `ERC20BurnableUpgradeable` | `uint256[50] __gap` | Reserved gap |
| `201` (`0xc9`) | `PausableUpgradeable` | `bool _paused` | `false` (`0x0`) |
| `202 – 250` | `PausableUpgradeable` | `uint256[49] __gap` | Reserved gap |
| `251 – 300` | `ERC20PausableUpgradeable` | `uint256[50] __gap` | Reserved gap |
| `301 – 302` | `EIP712Upgradeable` | `_HASHED_NAME`, `_HASHED_VERSION` | `keccak256("PUNDIX")`, `keccak256("1")` |
| `303 – 352` | `EIP712Upgradeable` | `uint256[50] __gap` | Reserved gap |
| `353` (`0x161`) | `ERC20PermitUpgradeable` | `mapping(address => Counter) _nonces` | EIP-2612 nonces |
| `354` (`0x162`) | `ERC20PermitUpgradeable` | `bytes32 _PERMIT_TYPEHASH` | `0x6e71edae12b1b97f4d1f60370fef10105fa2faae0126114a169c64845d6126c9` |
| `355 – 403` | `ERC20PermitUpgradeable` | `uint256[49] __gap` | Reserved gap |
| `404` (`0x194`) | `PUNDIXToken` (V2) | `mapping(address => bool) _blacklisted` | Appended safely at end of layout |

### 3.2 Live Supply & Governance State
- **Initial Supply Minted:** `258,498,693.019069996455928086` PUNDIX (`258498693019069996455928086` wei)
- **Current Total Supply:** `258,386,541.099924396455928086` PUNDIX (`258386541099924396455928086` wei)
- **Total Burned to Date:** `112,151.9191456` PUNDIX (`112151919145600000000000` wei)
- **Paused:** `false`
- **Admin Safe (`0x31d4DfB874cf5C33D5612838Ef9D37E995794b7d`):** Gnosis `SafeProxy` (`masterCopy` `0x41675c099f32341bf84bfc5382af534df5c7461a`) configured as a **3-of-5 multisig** with owners:
  1. `0xfa4bd7661f14026f5ab3a9c96d74d515d9ca8121`
  2. `0x8ba5df8adf44e98dfef8472a7b42315cd7615551`
  3. `0x1296d055fd4f7c53768ba1a39ddef9871d7edaf5`
  4. `0xb9c691912f2d76d21666b62eec4c8cc823622894`
  5. `0xbb645cf397f3440085f5144a8a4282da23bb3b19`

---

## 4. Detailed Findings

### [F-01] `transferAndCall` Checks Recipient's Balance Instead of Sender's Balance (Medium — Functional Bug)
**Location:** `pundix/PUNDIXToken.sol` lines 2178–2183 (`pundix/PUNDIXTokenProxy.sol` lines 2145–2150)

```solidity
function transferAndCall(address recipient, uint256 amount, bytes memory data) public {
    require(recipient != address(0), "transfer to the zero address");
    require(amount <= balanceOf(recipient), "insufficient balance"); // <-- BUG: checks recipient, not _msgSender()
    transfer(recipient, amount);
    require(TokenRecipient(recipient).tokenFallback(msg.sender, amount, data));
}
```

- **Root Cause:** Line 2180 checks `amount <= balanceOf(recipient)` instead of `amount <= balanceOf(_msgSender())` (which is redundant anyway since `_transfer` checks `_balances[sender].sub(amount, "ERC20: transfer amount exceeds balance")`).
- **Impact:** Any call to `transferAndCall` where `recipient` holds fewer tokens than `amount` — such as a newly deployed payment processor, bridge, or staking contract with `0` balance — **unconditionally reverts with `"insufficient balance"`**, even when the caller has plenty of PUNDIX.
- **Additional Notes:** `transferAndCall` also invokes external contract code `TokenRecipient(recipient).tokenFallback(msg.sender, amount, data)` without a `nonReentrant` modifier. Because `transfer(recipient, amount)` follows Checks-Effects-Interactions and updates balances before the callback, PUNDIX's internal accounting cannot be corrupted, but downstream contracts implementing `tokenFallback` must guard against reentrancy themselves.

---

### [F-02] Proxy Admin Address Collides With Sole `ADMIN_ROLE` / `DEFAULT_ADMIN_ROLE` Holder (Medium — Governance / Emergency Response)
**Location:** `pundix/PUNDIXTokenProxy.sol` lines 1632–1635 & On-Chain State

```solidity
function _willFallback() internal override virtual {
    require(msg.sender != _admin(), "Cannot call fallback function from the proxy admin");
    super._willFallback();
}
```

- **Root Cause:** On-chain inspection shows that the EIP-1967 Proxy Admin (`0x31d4DfB874cf5C33D5612838Ef9D37E995794b7d`) is **also** the sole member (`getRoleMemberCount == 1`) of both `DEFAULT_ADMIN_ROLE` and `ADMIN_ROLE` in `PUNDIXToken`.
- **Impact:** Because OpenZeppelin's Transparent Proxy explicitly blocks `_admin()` from hitting `_fallback()`, **any direct call from the 3-of-5 Safe `0x31d4DfB8...4b7d` to `pause()`, `unpause()`, `blacklist()`, `unBlacklist()`, `grantRole()`, `revokeRole()`, or `transferERCToken()` on `0x0FD1...0C38` will revert with `"Cannot call fallback function from the proxy admin"`**.
- **Workaround / Remediation:** During an emergency requiring `pause()` or `blacklist()`, the Safe cannot call those functions directly. It would have to either:
  1. Call `changeAdmin(proxyAdminContract)` first to separate the EIP-1967 proxy admin role (recommended best practice: use a dedicated `ProxyAdmin` contract owned by the Safe), or
  2. Call `upgradeToAndCall(0x2d66b3b2d210d6bc744fc3e84ac179c1bd1975bb, abi.encodeWithSignature("pause()"))`, which executes `delegatecall` inside `ifAdmin` without passing through `_willFallback()` (at the cost of redundantly writing `IMPLEMENTATION_SLOT` and emitting `Upgraded`).

---

### [F-03] EIP-2612 Permit Domain Name (`"PUNDIX"`) Differs From `ERC20.name()` (`"Pundi X Token"`) (Low — Integration Pitfall)
**Location:** `pundix/PUNDIXToken.sol` lines 2111 & 2115

```solidity
__ERC20_init_unchained("Pundi X Token", "PUNDIX");
...
__ERC20Permit_init("PUNDIX");
```

- **Root Cause:** `__ERC20_init_unchained` sets `name()` to `"Pundi X Token"`, whereas `__ERC20Permit_init` sets the EIP-712 domain `name` to `"PUNDIX"`.
- **Impact:** Standard frontend libraries and dApp SDKs that build EIP-2612 `EIP712Domain` payloads using `await token.name()` (`"Pundi X Token"`) will generate invalid `permit` signatures that revert with `"ERC20Permit: invalid signature"`. Integrators must either read `DOMAIN_SEPARATOR()` directly on-chain or pass `name: "PUNDIX"`, `version: "1"`.
- **Positive Note on Chain Forks:** Unlike older EIP-2612 tokens that cached `DOMAIN_SEPARATOR` in storage, `EIP712Upgradeable._domainSeparatorV4()` dynamically reads `chainid()` on every call, preventing cross-fork replay attacks.

---

### [F-04] `transferERCToken` Lacks `SafeERC20` Wrapper (Low)
**Location:** `pundix/PUNDIXToken.sol` lines 2172–2175

```solidity
function transferERCToken(address tokenContractAddress, address to, uint256 amount) public {
    require(hasRole(ADMIN_ROLE, _msgSender()), "must have admin role to transfer other ERC20");
    require(IERC20Upgradeable(tokenContractAddress).transfer(to, amount));
}
```

- **Impact:** Non-compliant ERC-20 tokens on Ethereum Mainnet that do not return a `bool` from `transfer` (most notably `USDT`) cause `IERC20Upgradeable(...).transfer(...)` to revert during ABI return-data decoding under Solidity `0.7.6`. Any such tokens accidentally sent to the proxy cannot be rescued via `transferERCToken` without upgrading the implementation to use `SafeERC20Upgradeable.safeTransfer`.

---

### [F-05] Uninitialized Standalone Implementation Contract (`0x2d66...75bb`) (Low / Informational)
- **Observation:** Storage slot `0x0` on `0x2d66b3b2d210d6bc744fc3e84ac179c1bd1975bb` is `0x0` (`_initialized == false`).
- **Risk Assessment:** **No risk to the proxy or user funds.** Because upgrade routing is stored in `PUNDIXTokenProxy`'s EIP-1967 slot and `PUNDIXToken` contains neither `selfdestruct` nor `delegatecall`, initializing the implementation directly cannot affect `0x0FD1...0C38`. At worst, an external caller could invoke `initialize` on `0x2d66...75bb` directly to emit events from the implementation address or call `transferERCToken` for tokens mistakenly sent directly to `0x2d66...75bb` rather than the proxy.

---

### [F-06] Blacklist Semantics & Unbounded Batch Loops (Low / Design)
**Location:** `pundix/PUNDIXToken.sol` lines 2128–2160
- **Coverage:** `_beforeTokenTransfer` checks `from`, `to`, and `_msgSender()`, which properly blocks direct transfers, `transferFrom` by a blacklisted spender, `transferFrom` of a blacklisted owner's tokens, and `burn`/`burnFrom`. However, `approve`, `increaseAllowance`, `decreaseAllowance`, and `permit` do not invoke `_beforeTokenTransfer`, so blacklisted addresses can still modify allowances while frozen.
- **Locked Supply:** Unlike USDC/USDT, there is no `destroyBlackFunds` or admin seizure function; tokens held by blacklisted addresses remain counted in `totalSupply()` unless a future implementation upgrade adds recovery/burn logic.
- **Gas:** `blacklist(address[])` and `unBlacklist(address[])` loop over arbitrary-length arrays; callers must keep batch sizes reasonable to stay below block gas limits.

---

### [F-07] Upgradeability & Centralization Profile (Informational / Trust Model)
- **Zero-Delay Upgrades:** The 3-of-5 Gnosis Safe (`0x31d4DfB8...4b7d`) can upgrade `PUNDIXTokenProxy` immediately (`0` block/time delay, no `TimelockController`). Token holders and integrating DeFi protocols rely on the security and honesty of at least 3 of the 5 Safe signers.
- **Immutable Supply Under Current Implementation:** Outside of an implementation upgrade, no privileged role can mint additional `PUNDIX` tokens.

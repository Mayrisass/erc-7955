// SPDX-License-Identifier: MIT
pragma solidity ^0.7.6;

library SafeMathUpgradeable {
    function add(uint256 a, uint256 b) internal pure returns (uint256) {
        uint256 c = a + b;
        require(c >= a, "SafeMath: addition overflow");
        return c;
    }

    function sub(uint256 a, uint256 b) internal pure returns (uint256) {
        return sub(a, b, "SafeMath: subtraction overflow");
    }

    function sub(uint256 a, uint256 b, string memory errorMessage) internal pure returns (uint256) {
        require(b <= a, errorMessage);
        uint256 c = a - b;
        return c;
    }

    function mul(uint256 a, uint256 b) internal pure returns (uint256) {
        if (a == 0) {
            return 0;
        }
        uint256 c = a * b;
        require(c / a == b, "SafeMath: multiplication overflow");
        return c;
    }

    function div(uint256 a, uint256 b) internal pure returns (uint256) {
        return div(a, b, "SafeMath: division by zero");
    }

    function div(uint256 a, uint256 b, string memory errorMessage) internal pure returns (uint256) {
        require(b > 0, errorMessage);
        uint256 c = a / b;
        return c;
    }

    function mod(uint256 a, uint256 b) internal pure returns (uint256) {
        return mod(a, b, "SafeMath: modulo by zero");
    }

    function mod(uint256 a, uint256 b, string memory errorMessage) internal pure returns (uint256) {
        require(b != 0, errorMessage);
        return a % b;
    }
}

library EnumerableSetUpgradeable {
    struct Set {
        bytes32[] _values;
        mapping(bytes32 => uint256) _indexes;
    }

    function _add(Set storage set, bytes32 value) private returns (bool) {
        if (!_contains(set, value)) {
            set._values.push(value);
            set._indexes[value] = set._values.length;
            return true;
        } else {
            return false;
        }
    }

    function _remove(Set storage set, bytes32 value) private returns (bool) {
        uint256 valueIndex = set._indexes[value];
        if (valueIndex != 0) {
            uint256 toDeleteIndex = valueIndex - 1;
            uint256 lastIndex = set._values.length - 1;
            bytes32 lastvalue = set._values[lastIndex];
            set._values[toDeleteIndex] = lastvalue;
            set._indexes[lastvalue] = toDeleteIndex + 1;
            set._values.pop();
            delete set._indexes[value];
            return true;
        } else {
            return false;
        }
    }

    function _contains(Set storage set, bytes32 value) private view returns (bool) {
        return set._indexes[value] != 0;
    }

    function _length(Set storage set) private view returns (uint256) {
        return set._values.length;
    }

    function _at(Set storage set, uint256 index) private view returns (bytes32) {
        require(set._values.length > index, "EnumerableSet: index out of bounds");
        return set._values[index];
    }

    struct AddressSet {
        Set _inner;
    }

    function add(AddressSet storage set, address value) internal returns (bool) {
        return _add(set._inner, bytes32(uint256(value)));
    }

    function remove(AddressSet storage set, address value) internal returns (bool) {
        return _remove(set._inner, bytes32(uint256(value)));
    }

    function contains(AddressSet storage set, address value) internal view returns (bool) {
        return _contains(set._inner, bytes32(uint256(value)));
    }

    function length(AddressSet storage set) internal view returns (uint256) {
        return _length(set._inner);
    }

    function at(AddressSet storage set, uint256 index) internal view returns (address) {
        return address(uint256(_at(set._inner, index)));
    }
}

library AddressUpgradeable {
    function isContract(address account) internal view returns (bool) {
        uint256 size;
        // solhint-disable-next-line no-inline-assembly
        assembly {
            size := extcodesize(account)
        }
        return size > 0;
    }

    function sendValue(address payable recipient, uint256 amount) internal {
        require(address(this).balance >= amount, "Address: insufficient balance");
        // solhint-disable-next-line avoid-low-level-calls, avoid-call-value
        (bool success, ) = recipient.call{value: amount}("");
        require(success, "Address: unable to send value, recipient may have reverted");
    }

    function functionCall(address target, bytes memory data) internal returns (bytes memory) {
        return functionCall(target, data, "Address: low-level call failed");
    }

    function functionCall(
        address target,
        bytes memory data,
        string memory errorMessage
    ) internal returns (bytes memory) {
        return functionCallWithValue(target, data, 0, errorMessage);
    }

    function functionCallWithValue(
        address target,
        bytes memory data,
        uint256 value,
        string memory errorMessage
    ) internal returns (bytes memory) {
        require(address(this).balance >= value, "Address: insufficient balance for call");
        require(isContract(target), "Address: call to non-contract");
        // solhint-disable-next-line avoid-low-level-calls
        (bool success, bytes memory returndata) = target.call{value: value}(data);
        return _verifyCallResult(success, returndata, errorMessage);
    }

    function _verifyCallResult(
        bool success,
        bytes memory returndata,
        string memory errorMessage
    ) private pure returns (bytes memory) {
        if (success) {
            return returndata;
        } else {
            if (returndata.length > 0) {
                // solhint-disable-next-line no-inline-assembly
                assembly {
                    let returndata_size := mload(returndata)
                    revert(add(32, returndata), returndata_size)
                }
            } else {
                revert(errorMessage);
            }
        }
    }
}

abstract contract Initializable {
    bool private _initialized;
    bool private _initializing;

    modifier initializer() {
        require(
            _initializing || _isConstructor() || !_initialized,
            "Initializable: contract is already initialized"
        );

        bool isTopLevelCall = !_initializing;
        if (isTopLevelCall) {
            _initializing = true;
            _initialized = true;
        }

        _;

        if (isTopLevelCall) {
            _initializing = false;
        }
    }

    function _disableInitializers() internal {
        require(!_initializing, "Initializable: contract is initializing");
        _initialized = true;
    }

    function _isConstructor() private view returns (bool) {
        address self = address(this);
        uint256 cs;
        // solhint-disable-next-line no-inline-assembly
        assembly {
            cs := extcodesize(self)
        }
        return cs == 0;
    }
}

abstract contract ContextUpgradeable is Initializable {
    function __Context_init() internal initializer {
        __Context_init_unchained();
    }

    function __Context_init_unchained() internal initializer {}

    function _msgSender() internal view virtual returns (address payable) {
        return msg.sender;
    }

    function _msgData() internal view virtual returns (bytes memory) {
        this;
        return msg.data;
    }

    uint256[50] private __gap;
}

interface IERC20Upgradeable {
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address recipient, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool);

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
}

/**
 * @dev SafeERC20 wrapper handling non-standard ERC-20 tokens (e.g., Mainnet USDT)
 *      that do not return a boolean from `transfer`.
 */
library SafeERC20Upgradeable {
    using AddressUpgradeable for address;

    function safeTransfer(IERC20Upgradeable token, address to, uint256 value) internal {
        _callOptionalReturn(token, abi.encodeWithSelector(token.transfer.selector, to, value));
    }

    function _callOptionalReturn(IERC20Upgradeable token, bytes memory data) private {
        bytes memory returndata = address(token).functionCall(data, "SafeERC20: low-level call failed");
        if (returndata.length > 0) {
            require(abi.decode(returndata, (bool)), "SafeERC20: ERC20 operation did not succeed");
        }
    }
}

abstract contract PausableUpgradeable is Initializable, ContextUpgradeable {
    event Paused(address account);
    event Unpaused(address account);

    bool private _paused;

    function __Pausable_init() internal initializer {
        __Context_init_unchained();
        __Pausable_init_unchained();
    }

    function __Pausable_init_unchained() internal initializer {
        _paused = false;
    }

    function paused() public view returns (bool) {
        return _paused;
    }

    modifier whenNotPaused() {
        require(!_paused, "Pausable: paused");
        _;
    }

    modifier whenPaused() {
        require(_paused, "Pausable: not paused");
        _;
    }

    function _pause() internal virtual whenNotPaused {
        _paused = true;
        emit Paused(_msgSender());
    }

    function _unpause() internal virtual whenPaused {
        _paused = false;
        emit Unpaused(_msgSender());
    }

    uint256[49] private __gap;
}

contract ERC20Upgradeable is Initializable, ContextUpgradeable, IERC20Upgradeable {
    using SafeMathUpgradeable for uint256;

    mapping(address => uint256) private _balances;
    mapping(address => mapping(address => uint256)) private _allowances;
    uint256 private _totalSupply;
    string private _name;
    string private _symbol;
    uint8 private _decimals;

    function __ERC20_init(string memory name_, string memory symbol_) internal initializer {
        __Context_init_unchained();
        __ERC20_init_unchained(name_, symbol_);
    }

    function __ERC20_init_unchained(string memory name_, string memory symbol_) internal initializer {
        _name = name_;
        _symbol = symbol_;
        _decimals = 18;
    }

    function name() public view returns (string memory) {
        return _name;
    }

    function symbol() public view returns (string memory) {
        return _symbol;
    }

    function decimals() public view returns (uint8) {
        return _decimals;
    }

    function totalSupply() public view override returns (uint256) {
        return _totalSupply;
    }

    function balanceOf(address account) public view override returns (uint256) {
        return _balances[account];
    }

    function transfer(address recipient, uint256 amount) public virtual override returns (bool) {
        _transfer(_msgSender(), recipient, amount);
        return true;
    }

    function allowance(address owner, address spender) public view virtual override returns (uint256) {
        return _allowances[owner][spender];
    }

    function approve(address spender, uint256 amount) public virtual override returns (bool) {
        _approve(_msgSender(), spender, amount);
        return true;
    }

    function transferFrom(
        address sender,
        address recipient,
        uint256 amount
    ) public virtual override returns (bool) {
        _transfer(sender, recipient, amount);
        _approve(
            sender,
            _msgSender(),
            _allowances[sender][_msgSender()].sub(amount, "ERC20: transfer amount exceeds allowance")
        );
        return true;
    }

    function increaseAllowance(address spender, uint256 addedValue) public virtual returns (bool) {
        _approve(_msgSender(), spender, _allowances[_msgSender()][spender].add(addedValue));
        return true;
    }

    function decreaseAllowance(address spender, uint256 subtractedValue) public virtual returns (bool) {
        _approve(
            _msgSender(),
            spender,
            _allowances[_msgSender()][spender].sub(subtractedValue, "ERC20: decreased allowance below zero")
        );
        return true;
    }

    function _transfer(address sender, address recipient, uint256 amount) internal virtual {
        require(sender != address(0), "ERC20: transfer from the zero address");
        require(recipient != address(0), "ERC20: transfer to the zero address");

        _beforeTokenTransfer(sender, recipient, amount);

        _balances[sender] = _balances[sender].sub(amount, "ERC20: transfer amount exceeds balance");
        _balances[recipient] = _balances[recipient].add(amount);
        emit Transfer(sender, recipient, amount);
    }

    function _mint(address account, uint256 amount) internal virtual {
        require(account != address(0), "ERC20: mint to the zero address");

        _beforeTokenTransfer(address(0), account, amount);

        _totalSupply = _totalSupply.add(amount);
        _balances[account] = _balances[account].add(amount);
        emit Transfer(address(0), account, amount);
    }

    function _burn(address account, uint256 amount) internal virtual {
        require(account != address(0), "ERC20: burn from the zero address");

        _beforeTokenTransfer(account, address(0), amount);

        _balances[account] = _balances[account].sub(amount, "ERC20: burn amount exceeds balance");
        _totalSupply = _totalSupply.sub(amount);
        emit Transfer(account, address(0), amount);
    }

    function _approve(address owner, address spender, uint256 amount) internal virtual {
        require(owner != address(0), "ERC20: approve from the zero address");
        require(spender != address(0), "ERC20: approve to the zero address");

        _allowances[owner][spender] = amount;
        emit Approval(owner, spender, amount);
    }

    function _setupDecimals(uint8 decimals_) internal {
        _decimals = decimals_;
    }

    function _beforeTokenTransfer(address from, address to, uint256 amount) internal virtual {}

    uint256[44] private __gap;
}

abstract contract ERC20PausableUpgradeable is Initializable, ERC20Upgradeable, PausableUpgradeable {
    function __ERC20Pausable_init() internal initializer {
        __Context_init_unchained();
        __Pausable_init_unchained();
        __ERC20Pausable_init_unchained();
    }

    function __ERC20Pausable_init_unchained() internal initializer {}

    function _beforeTokenTransfer(address from, address to, uint256 amount) internal virtual override {
        super._beforeTokenTransfer(from, to, amount);
        require(!paused(), "ERC20Pausable: token transfer while paused");
    }

    uint256[50] private __gap;
}

abstract contract ERC20BurnableUpgradeable is Initializable, ContextUpgradeable, ERC20Upgradeable {
    using SafeMathUpgradeable for uint256;

    function __ERC20Burnable_init() internal initializer {
        __Context_init_unchained();
        __ERC20Burnable_init_unchained();
    }

    function __ERC20Burnable_init_unchained() internal initializer {}

    function burn(uint256 amount) public virtual {
        _burn(_msgSender(), amount);
    }

    function burnFrom(address account, uint256 amount) public virtual {
        uint256 decreasedAllowance = allowance(account, _msgSender()).sub(
            amount,
            "ERC20: burn amount exceeds allowance"
        );
        _approve(account, _msgSender(), decreasedAllowance);
        _burn(account, amount);
    }

    uint256[50] private __gap;
}

abstract contract AccessControlUpgradeable is Initializable, ContextUpgradeable {
    using EnumerableSetUpgradeable for EnumerableSetUpgradeable.AddressSet;
    using AddressUpgradeable for address;

    struct RoleData {
        EnumerableSetUpgradeable.AddressSet members;
        bytes32 adminRole;
    }

    mapping(bytes32 => RoleData) private _roles;

    bytes32 public constant DEFAULT_ADMIN_ROLE = 0x00;

    event RoleAdminChanged(bytes32 indexed role, bytes32 indexed previousAdminRole, bytes32 indexed newAdminRole);
    event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender);
    event RoleRevoked(bytes32 indexed role, address indexed account, address indexed sender);

    function __AccessControl_init() internal initializer {
        __Context_init_unchained();
        __AccessControl_init_unchained();
    }

    function __AccessControl_init_unchained() internal initializer {}

    function hasRole(bytes32 role, address account) public view returns (bool) {
        return _roles[role].members.contains(account);
    }

    function getRoleMemberCount(bytes32 role) public view returns (uint256) {
        return _roles[role].members.length();
    }

    function getRoleMember(bytes32 role, uint256 index) public view returns (address) {
        return _roles[role].members.at(index);
    }

    function getRoleAdmin(bytes32 role) public view returns (bytes32) {
        return _roles[role].adminRole;
    }

    function grantRole(bytes32 role, address account) public virtual {
        require(hasRole(_roles[role].adminRole, _msgSender()), "AccessControl: sender must be an admin to grant");
        _grantRole(role, account);
    }

    function revokeRole(bytes32 role, address account) public virtual {
        require(hasRole(_roles[role].adminRole, _msgSender()), "AccessControl: sender must be an admin to revoke");
        _revokeRole(role, account);
    }

    function renounceRole(bytes32 role, address account) public virtual {
        require(account == _msgSender(), "AccessControl: can only renounce roles for self");
        _revokeRole(role, account);
    }

    function _setupRole(bytes32 role, address account) internal virtual {
        _grantRole(role, account);
    }

    function _setRoleAdmin(bytes32 role, bytes32 adminRole) internal virtual {
        emit RoleAdminChanged(role, _roles[role].adminRole, adminRole);
        _roles[role].adminRole = adminRole;
    }

    function _grantRole(bytes32 role, address account) private {
        if (_roles[role].members.add(account)) {
            emit RoleGranted(role, account, _msgSender());
        }
    }

    function _revokeRole(bytes32 role, address account) private {
        if (_roles[role].members.remove(account)) {
            emit RoleRevoked(role, account, _msgSender());
        }
    }

    uint256[49] private __gap;
}

library ECDSAUpgradeable {
    function recover(bytes32 hash, bytes memory signature) internal pure returns (address) {
        if (signature.length != 65) {
            revert("ECDSA: invalid signature length");
        }

        bytes32 r;
        bytes32 s;
        uint8 v;

        // solhint-disable-next-line no-inline-assembly
        assembly {
            r := mload(add(signature, 0x20))
            s := mload(add(signature, 0x40))
            v := byte(0, mload(add(signature, 0x60)))
        }

        return recover(hash, v, r, s);
    }

    function recover(bytes32 hash, uint8 v, bytes32 r, bytes32 s) internal pure returns (address) {
        require(
            uint256(s) <= 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0,
            "ECDSA: invalid signature 's' value"
        );
        require(v == 27 || v == 28, "ECDSA: invalid signature 'v' value");

        address signer = ecrecover(hash, v, r, s);
        require(signer != address(0), "ECDSA: invalid signature");

        return signer;
    }
}

library CountersUpgradeable {
    using SafeMathUpgradeable for uint256;

    struct Counter {
        uint256 _value;
    }

    function current(Counter storage counter) internal view returns (uint256) {
        return counter._value;
    }

    function increment(Counter storage counter) internal {
        counter._value += 1;
    }

    function decrement(Counter storage counter) internal {
        counter._value = counter._value.sub(1);
    }
}

abstract contract EIP712Upgradeable is Initializable {
    bytes32 private _HASHED_NAME;
    bytes32 private _HASHED_VERSION;
    bytes32 private constant _TYPE_HASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    function __EIP712_init(string memory name, string memory version) internal initializer {
        __EIP712_init_unchained(name, version);
    }

    function __EIP712_init_unchained(string memory name, string memory version) internal initializer {
        _HASHED_NAME = keccak256(bytes(name));
        _HASHED_VERSION = keccak256(bytes(version));
    }

    function _domainSeparatorV4() internal view returns (bytes32) {
        return _buildDomainSeparator(_TYPE_HASH, _EIP712NameHash(), _EIP712VersionHash());
    }

    function _buildDomainSeparator(
        bytes32 typeHash,
        bytes32 name,
        bytes32 version
    ) private view returns (bytes32) {
        return keccak256(abi.encode(typeHash, name, version, _getChainId(), address(this)));
    }

    function _hashTypedDataV4(bytes32 structHash) internal view virtual returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", _domainSeparatorV4(), structHash));
    }

    function _getChainId() private view returns (uint256 chainId) {
        this;
        // solhint-disable-next-line no-inline-assembly
        assembly {
            chainId := chainid()
        }
    }

    function _EIP712NameHash() internal view virtual returns (bytes32) {
        return _HASHED_NAME;
    }

    function _EIP712VersionHash() internal view virtual returns (bytes32) {
        return _HASHED_VERSION;
    }

    uint256[50] private __gap;
}

interface IERC20PermitUpgradeable {
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    function nonces(address owner) external view returns (uint256);
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}

abstract contract ERC20PermitUpgradeable is
    Initializable,
    ERC20Upgradeable,
    IERC20PermitUpgradeable,
    EIP712Upgradeable
{
    using CountersUpgradeable for CountersUpgradeable.Counter;

    mapping(address => CountersUpgradeable.Counter) private _nonces;
    bytes32 private _PERMIT_TYPEHASH;

    function __ERC20Permit_init(string memory name) internal initializer {
        __Context_init_unchained();
        __EIP712_init_unchained(name, "1");
        __ERC20Permit_init_unchained(name);
    }

    function __ERC20Permit_init_unchained(string memory) internal initializer {
        _PERMIT_TYPEHASH = keccak256(
            "Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"
        );
    }

    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) public virtual override {
        require(block.timestamp <= deadline, "ERC20Permit: expired deadline");

        bytes32 structHash = keccak256(
            abi.encode(_PERMIT_TYPEHASH, owner, spender, value, _nonces[owner].current(), deadline)
        );

        bytes32 hash = _hashTypedDataV4(structHash);
        address signer = ECDSAUpgradeable.recover(hash, v, r, s);
        require(signer == owner, "ERC20Permit: invalid signature");

        _nonces[owner].increment();
        _approve(owner, spender, value);
    }

    function nonces(address owner) public view override returns (uint256) {
        return _nonces[owner].current();
    }

    function DOMAIN_SEPARATOR() external view override returns (bytes32) {
        return _domainSeparatorV4();
    }

    uint256[49] private __gap;
}

interface TokenRecipient {
    function tokenFallback(address _sender, uint256 _value, bytes calldata _extraData) external returns (bool);
}

/**
 * @title PUNDIXToken (Hardened V3 Implementation with Native ETH & SafeERC20 Withdrawal)
 * @dev Preserves 100% storage-slot compatibility with PUNDIX V1/V2 through slot 404 (`_blacklisted`),
 *      appending `_reentrancyStatus` at slot 405 and `_withdrawalRecipient` at slot 406.
 *
 *      Audit fixes & enhancements included:
 *        - [F-01] `transferAndCall` checks `balanceOf(_msgSender())`, verifies `recipient` is a contract,
 *                 guards against reentrancy, and forwards `_msgSender()` to `tokenFallback`.
 *        - [F-03] EIP-2612 `DOMAIN_SEPARATOR` name matches `ERC20.name()` ("Pundi X Token").
 *        - [F-04] `transferERCToken` and `withdrawAllERCToken` use `SafeERC20Upgradeable` (USDT-compatible).
 *        - [F-05] Constructor locks standalone implementation storage (`_disableInitializers()`).
 *        - [F-06] Blacklist enforced on `_approve` (`approve`/`permit`) as well as `_beforeTokenTransfer`,
 *                 with bounded batch size (`MAX_BLACKLIST_BATCH = 200`).
 *        - Native ETH deposit (`receive()`, `depositETH()`) and withdrawal (`withdrawETH`, `withdrawAllETH`,
 *          `withdrawETHTo`) wired to `0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`.
 */
contract PUNDIXToken is
    Initializable,
    ContextUpgradeable,
    AccessControlUpgradeable,
    ERC20BurnableUpgradeable,
    ERC20PausableUpgradeable,
    ERC20PermitUpgradeable
{
    using SafeERC20Upgradeable for IERC20Upgradeable;

    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    address payable public constant CONFIGURED_WALLET = 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64;
    uint256 public constant INITIAL_SUPPLY = 258498693019069996455928086;
    uint256 public constant MAX_BLACKLIST_BATCH = 200;

    uint256 private constant _NOT_ENTERED = 1;
    uint256 private constant _ENTERED = 2;

    // Slot 404 (preserved from V2)
    mapping(address => bool) private _blacklisted;

    // Slot 405 (appended in V3 for reentrancy protection)
    uint256 private _reentrancyStatus;

    // Slot 406 (appended in V3 for ETH / ERC-20 withdrawal destination)
    address payable private _withdrawalRecipient;

    event Blacklisted(address indexed account);
    event UnBlacklisted(address indexed account);
    event EthReceived(address indexed sender, uint256 amount);
    event EthWithdrawn(address indexed to, uint256 amount, address indexed triggeredBy);
    event ERC20TokenWithdrawn(
        address indexed token,
        address indexed to,
        uint256 amount,
        address indexed triggeredBy
    );
    event WithdrawalRecipientUpdated(address indexed previousRecipient, address indexed newRecipient);

    modifier nonReentrant() {
        require(_reentrancyStatus != _ENTERED, "ReentrancyGuard: reentrant call");
        _reentrancyStatus = _ENTERED;
        _;
        _reentrancyStatus = _NOT_ENTERED;
    }

    modifier onlyAdminRole() {
        require(hasRole(ADMIN_ROLE, _msgSender()), "PUNDIXToken: caller must have ADMIN_ROLE");
        _;
    }

    /// @dev Permanently locks initialization on the standalone logic contract ([F-05]).
    constructor() {
        _disableInitializers();
    }

    /**
     * @notice Initializes token state for `to` (granting roles & setting withdrawal wallet to `to`).
     */
    function initialize(address to) public virtual initializer {
        require(to != address(0), "PUNDIXToken: zero recipient address");
        _initializeAll(to, to, payable(to));
    }

    /**
     * @notice Initializes token state with explicit supply recipient, admin, and withdrawal wallet.
     */
    function initializeWithRoles(
        address to,
        address admin,
        address payable withdrawalWallet
    ) public virtual initializer {
        require(to != address(0), "PUNDIXToken: zero supply recipient");
        require(admin != address(0), "PUNDIXToken: zero admin address");
        require(withdrawalWallet != address(0), "PUNDIXToken: zero withdrawal wallet");
        _initializeAll(to, admin, withdrawalWallet);
    }

    function _initializeAll(
        address to,
        address admin,
        address payable withdrawalWallet
    ) private {
        __Context_init_unchained();
        __AccessControl_init_unchained();
        __ERC20_init_unchained("Pundi X Token", "PUNDIX");
        __ERC20Burnable_init_unchained();
        __Pausable_init_unchained();
        __ERC20Pausable_init_unchained();
        // [F-03] Matches ERC20.name() ("Pundi X Token") so standard EIP-2612 SDKs succeed
        __ERC20Permit_init("Pundi X Token");

        _reentrancyStatus = _NOT_ENTERED;
        _withdrawalRecipient = withdrawalWallet;
        emit WithdrawalRecipientUpdated(address(0), withdrawalWallet);

        _setupRole(DEFAULT_ADMIN_ROLE, admin);
        _setupRole(ADMIN_ROLE, admin);

        _mint(to, INITIAL_SUPPLY);
    }

    // =========================================================================
    // Native Ethereum Deposit & Withdrawal
    // =========================================================================

    receive() external payable {
        emit EthReceived(msg.sender, msg.value);
    }

    function depositETH() external payable {
        require(msg.value > 0, "PUNDIXToken: zero ETH deposit");
        emit EthReceived(_msgSender(), msg.value);
    }

    function ethBalance() external view returns (uint256) {
        return address(this).balance;
    }

    /**
     * @notice Returns the active ETH/ERC20 withdrawal wallet.
     *         Falls back to `CONFIGURED_WALLET` (`0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`)
     *         if upgraded from V2 prior to calling `setWithdrawalRecipient`.
     */
    function withdrawalRecipient() public view returns (address payable) {
        address payable recipient = _withdrawalRecipient;
        return recipient == address(0) ? CONFIGURED_WALLET : recipient;
    }

    function setWithdrawalRecipient(address payable newRecipient) external {
        require(
            hasRole(DEFAULT_ADMIN_ROLE, _msgSender()),
            "PUNDIXToken: must have DEFAULT_ADMIN_ROLE to update withdrawal wallet"
        );
        require(newRecipient != address(0), "PUNDIXToken: zero withdrawal wallet");
        address previous = withdrawalRecipient();
        _withdrawalRecipient = newRecipient;
        emit WithdrawalRecipientUpdated(previous, newRecipient);
    }

    /**
     * @notice Withdraws `amount` wei of ETH to `withdrawalRecipient()`
     *         (`0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`).
     */
    function withdrawETH(uint256 amount) external nonReentrant onlyAdminRole {
        require(amount > 0, "PUNDIXToken: zero withdrawal amount");
        require(address(this).balance >= amount, "PUNDIXToken: insufficient ETH balance");
        address payable recipient = withdrawalRecipient();
        AddressUpgradeable.sendValue(recipient, amount);
        emit EthWithdrawn(recipient, amount, _msgSender());
    }

    /**
     * @notice Sweeps 100% of the contract's ETH balance to `withdrawalRecipient()`
     *         (`0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`).
     */
    function withdrawAllETH() external nonReentrant onlyAdminRole returns (uint256 amount) {
        amount = address(this).balance;
        require(amount > 0, "PUNDIXToken: no ETH to withdraw");
        address payable recipient = withdrawalRecipient();
        AddressUpgradeable.sendValue(recipient, amount);
        emit EthWithdrawn(recipient, amount, _msgSender());
    }

    /**
     * @notice Withdraws `amount` wei of ETH to an explicit destination address.
     */
    function withdrawETHTo(address payable to, uint256 amount) external nonReentrant onlyAdminRole {
        require(to != address(0), "PUNDIXToken: withdraw to the zero address");
        require(amount > 0, "PUNDIXToken: zero withdrawal amount");
        require(address(this).balance >= amount, "PUNDIXToken: insufficient ETH balance");
        AddressUpgradeable.sendValue(to, amount);
        emit EthWithdrawn(to, amount, _msgSender());
    }

    // =========================================================================
    // Blacklist, Pause, SafeERC20 Rescue & ERC-677 Callback
    // =========================================================================

    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 amount
    ) internal virtual override(ERC20Upgradeable, ERC20PausableUpgradeable) {
        super._beforeTokenTransfer(from, to, amount);

        require(!_blacklisted[from], "blacklisted sender");
        require(!_blacklisted[to], "blacklisted recipient");
        require(!_blacklisted[_msgSender()], "blacklisted caller");
    }

    function _approve(address owner, address spender, uint256 amount) internal virtual override {
        require(!_blacklisted[owner], "blacklisted owner");
        require(!_blacklisted[spender], "blacklisted spender");
        require(!_blacklisted[_msgSender()], "blacklisted caller");
        super._approve(owner, spender, amount);
    }

    function isBlacklisted(address account) public view returns (bool) {
        return _blacklisted[account];
    }

    function blacklist(address[] memory accounts) public {
        require(hasRole(ADMIN_ROLE, _msgSender()), "must have admin role to blacklist");
        require(accounts.length <= MAX_BLACKLIST_BATCH, "blacklist batch exceeds limit");
        for (uint256 i = 0; i < accounts.length; i++) {
            require(accounts[i] != address(0), "blacklist the zero address");
            if (!_blacklisted[accounts[i]]) {
                _blacklisted[accounts[i]] = true;
                emit Blacklisted(accounts[i]);
            }
        }
    }

    function unBlacklist(address[] memory accounts) public {
        require(hasRole(ADMIN_ROLE, _msgSender()), "must have admin role to unblacklist");
        require(accounts.length <= MAX_BLACKLIST_BATCH, "unblacklist batch exceeds limit");
        for (uint256 i = 0; i < accounts.length; i++) {
            if (_blacklisted[accounts[i]]) {
                _blacklisted[accounts[i]] = false;
                emit UnBlacklisted(accounts[i]);
            }
        }
    }

    function pause() public virtual {
        require(hasRole(ADMIN_ROLE, _msgSender()), "must have admin role to pause");
        _pause();
    }

    function unpause() public virtual {
        require(hasRole(ADMIN_ROLE, _msgSender()), "must have admin role to unpause");
        _unpause();
    }

    /**
     * @notice Transfers `amount` of any ERC-20 token held by this contract to `to`
     *         using `SafeERC20Upgradeable` ([F-04] USDT-compatible).
     */
    function transferERCToken(
        address tokenContractAddress,
        address to,
        uint256 amount
    ) public nonReentrant {
        require(hasRole(ADMIN_ROLE, _msgSender()), "must have admin role to transfer other ERC20");
        require(tokenContractAddress != address(0), "PUNDIXToken: zero token address");
        require(to != address(0), "PUNDIXToken: transfer to the zero address");
        require(amount > 0, "PUNDIXToken: zero token amount");
        IERC20Upgradeable(tokenContractAddress).safeTransfer(to, amount);
        emit ERC20TokenWithdrawn(tokenContractAddress, to, amount, _msgSender());
    }

    /**
     * @notice Sweeps 100% of any ERC-20 token held by this contract to `withdrawalRecipient()`
     *         (`0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`).
     */
    function withdrawAllERCToken(
        address tokenContractAddress
    ) external nonReentrant onlyAdminRole returns (uint256 amount) {
        require(tokenContractAddress != address(0), "PUNDIXToken: zero token address");
        amount = IERC20Upgradeable(tokenContractAddress).balanceOf(address(this));
        require(amount > 0, "PUNDIXToken: no ERC20 balance to withdraw");
        address recipient = withdrawalRecipient();
        IERC20Upgradeable(tokenContractAddress).safeTransfer(recipient, amount);
        emit ERC20TokenWithdrawn(tokenContractAddress, recipient, amount, _msgSender());
    }

    /**
     * @notice Transfers `amount` tokens to contract `recipient` and invokes `tokenFallback` ([F-01] fixed).
     */
    function transferAndCall(
        address recipient,
        uint256 amount,
        bytes memory data
    ) public nonReentrant {
        require(recipient != address(0), "transfer to the zero address");
        require(amount <= balanceOf(_msgSender()), "insufficient balance");
        require(AddressUpgradeable.isContract(recipient), "transferAndCall: recipient is not a contract");
        _transfer(_msgSender(), recipient, amount);
        require(
            TokenRecipient(recipient).tokenFallback(_msgSender(), amount, data),
            "transferAndCall: tokenFallback rejected"
        );
    }
}

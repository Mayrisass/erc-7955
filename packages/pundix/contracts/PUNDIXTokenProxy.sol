// SPDX-License-Identifier: MIT
pragma solidity ^0.7.6;

/**
 * @dev Collection of functions related to the address type (EIP-1052 extcodehash check).
 */
library ProxyAddressUtils {
    function isContract(address account) internal view returns (bool) {
        bytes32 codehash;
        bytes32 accountHash = 0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470;
        // solhint-disable-next-line no-inline-assembly
        assembly {
            codehash := extcodehash(account)
        }
        return (codehash != accountHash && codehash != 0x0);
    }
}

/**
 * @title Proxy
 * @dev Delegates calls and plain ETH transfers to the implementation returned by `_implementation()`.
 */
abstract contract Proxy {
    fallback() external payable {
        _fallback();
    }

    receive() external payable {
        _fallback();
    }

    function _implementation() internal view virtual returns (address);

    function _delegate(address implementation) internal {
        // solhint-disable-next-line no-inline-assembly
        assembly {
            calldatacopy(0, 0, calldatasize())
            let result := delegatecall(gas(), implementation, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch result
            case 0 {
                revert(0, returndatasize())
            }
            default {
                return(0, returndatasize())
            }
        }
    }

    function _willFallback() internal virtual {}

    function _fallback() internal {
        _willFallback();
        _delegate(_implementation());
    }
}

/**
 * @title BaseUpgradeabilityProxy
 * @dev EIP-1967 implementation slot storage and upgrade primitives.
 */
contract BaseUpgradeabilityProxy is Proxy {
    event Upgraded(address indexed implementation);

    // bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1)
    bytes32 internal constant IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    function _implementation() internal view override returns (address impl) {
        bytes32 slot = IMPLEMENTATION_SLOT;
        // solhint-disable-next-line no-inline-assembly
        assembly {
            impl := sload(slot)
        }
    }

    function _upgradeTo(address newImplementation) internal {
        _setImplementation(newImplementation);
        emit Upgraded(newImplementation);
    }

    function _setImplementation(address newImplementation) internal {
        require(
            ProxyAddressUtils.isContract(newImplementation),
            "Cannot set a proxy implementation to a non-contract address"
        );
        bytes32 slot = IMPLEMENTATION_SLOT;
        // solhint-disable-next-line no-inline-assembly
        assembly {
            sstore(slot, newImplementation)
        }
    }
}

/**
 * @title BaseAdminUpgradeabilityProxy
 * @dev EIP-1967 Transparent Upgradeable Proxy admin dispatch.
 *      Admin should be a dedicated `PUNDIXProxyAdmin` contract so the token
 *      admin wallet never collides with `_willFallback()`.
 */
contract BaseAdminUpgradeabilityProxy is BaseUpgradeabilityProxy {
    event AdminChanged(address previousAdmin, address newAdmin);

    // bytes32(uint256(keccak256("eip1967.proxy.admin")) - 1)
    bytes32 internal constant ADMIN_SLOT =
        0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103;

    modifier ifAdmin() {
        if (msg.sender == _admin()) {
            _;
        } else {
            _fallback();
        }
    }

    function admin() external ifAdmin returns (address admin_) {
        admin_ = _admin();
    }

    function implementation() external ifAdmin returns (address implementation_) {
        implementation_ = _implementation();
    }

    function changeAdmin(address newAdmin) external ifAdmin {
        require(newAdmin != address(0), "Cannot change the admin of a proxy to the zero address");
        emit AdminChanged(_admin(), newAdmin);
        _setAdmin(newAdmin);
    }

    function upgradeTo(address newImplementation) external ifAdmin {
        _upgradeTo(newImplementation);
    }

    function upgradeToAndCall(address newImplementation, bytes calldata data) external payable ifAdmin {
        _upgradeTo(newImplementation);
        // solhint-disable-next-line avoid-low-level-calls
        (bool success, ) = newImplementation.delegatecall(data);
        require(success, "Proxy: upgradeToAndCall delegatecall failed");
    }

    function _admin() internal view returns (address adm) {
        bytes32 slot = ADMIN_SLOT;
        // solhint-disable-next-line no-inline-assembly
        assembly {
            adm := sload(slot)
        }
    }

    function _setAdmin(address newAdmin) internal {
        bytes32 slot = ADMIN_SLOT;
        // solhint-disable-next-line no-inline-assembly
        assembly {
            sstore(slot, newAdmin)
        }
    }

    function _willFallback() internal virtual override {
        require(msg.sender != _admin(), "Cannot call fallback function from the proxy admin");
        super._willFallback();
    }
}

/**
 * @title PUNDIXTokenProxy
 * @dev Hardened EIP-1967 Transparent Upgradeable Proxy supporting atomic initialization
 *      in the constructor (preventing front-running) as well as one-time post-deploy
 *      `initialize(address,address,bytes)` when deployed with `_logic == address(0)`.
 */
contract PUNDIXTokenProxy is BaseAdminUpgradeabilityProxy {
    constructor(address _logic, address _admin, bytes memory _data) payable {
        assert(IMPLEMENTATION_SLOT == bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1));
        assert(ADMIN_SLOT == bytes32(uint256(keccak256("eip1967.proxy.admin")) - 1));

        if (_logic != address(0)) {
            require(_admin != address(0), "Proxy: admin cannot be zero address");
            _setImplementation(_logic);
            _setAdmin(_admin);
            emit AdminChanged(address(0), _admin);
            if (_data.length > 0) {
                // solhint-disable-next-line avoid-low-level-calls
                (bool success, ) = _logic.delegatecall(_data);
                require(success, "Proxy: initialization delegatecall failed");
            }
        }
    }

    function initialize(address _logic, address _admin, bytes memory _data) public payable {
        require(_implementation() == address(0), "Proxy: already initialized");
        require(_admin != address(0), "Proxy: admin cannot be zero address");
        assert(IMPLEMENTATION_SLOT == bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1));
        assert(ADMIN_SLOT == bytes32(uint256(keccak256("eip1967.proxy.admin")) - 1));

        _setImplementation(_logic);
        _setAdmin(_admin);
        emit AdminChanged(address(0), _admin);

        if (_data.length > 0) {
            // solhint-disable-next-line avoid-low-level-calls
            (bool success, ) = _logic.delegatecall(_data);
            require(success, "Proxy: initialization delegatecall failed");
        }
    }
}

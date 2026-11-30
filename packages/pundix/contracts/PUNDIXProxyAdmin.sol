// SPDX-License-Identifier: MIT
pragma solidity ^0.7.6;

import {PUNDIXTokenProxy} from "./PUNDIXTokenProxy.sol";

/**
 * @title PUNDIXProxyAdmin
 * @dev Dedicated EIP-1967 proxy administration contract owned by the configured wallet
 *      (`0xD955B7c4Dada4831B4fD0c52818433C3d975cD64`).
 *      Separating `PUNDIXProxyAdmin` from the token's `ADMIN_ROLE` wallet ensures the
 *      owner wallet can directly call `withdrawETH`, `withdrawAllETH`, `pause`,
 *      `blacklist`, and `transferERCToken` on `PUNDIXTokenProxy` without triggering
 *      `"Cannot call fallback function from the proxy admin"`.
 */
contract PUNDIXProxyAdmin {
    address public constant CONFIGURED_OWNER = 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64;

    address private _owner;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    modifier onlyOwner() {
        require(msg.sender == _owner, "PUNDIXProxyAdmin: caller is not the owner");
        _;
    }

    constructor(address initialOwner) {
        require(initialOwner != address(0), "PUNDIXProxyAdmin: zero owner address");
        _owner = initialOwner;
        emit OwnershipTransferred(address(0), initialOwner);
    }

    function owner() public view returns (address) {
        return _owner;
    }

    function transferOwnership(address newOwner) public onlyOwner {
        require(newOwner != address(0), "PUNDIXProxyAdmin: new owner is the zero address");
        emit OwnershipTransferred(_owner, newOwner);
        _owner = newOwner;
    }

    function getProxyImplementation(PUNDIXTokenProxy proxy) public view returns (address) {
        // Staticcall proxy.implementation() from this contract (which is _admin())
        // solhint-disable-next-line avoid-low-level-calls
        (bool success, bytes memory returndata) = address(proxy).staticcall(hex"5c60da1b");
        require(success, "PUNDIXProxyAdmin: failed to read implementation");
        return abi.decode(returndata, (address));
    }

    function getProxyAdmin(PUNDIXTokenProxy proxy) public view returns (address) {
        // Staticcall proxy.admin() from this contract (which is _admin())
        // solhint-disable-next-line avoid-low-level-calls
        (bool success, bytes memory returndata) = address(proxy).staticcall(hex"f851a440");
        require(success, "PUNDIXProxyAdmin: failed to read admin");
        return abi.decode(returndata, (address));
    }

    function changeProxyAdmin(PUNDIXTokenProxy proxy, address newAdmin) public onlyOwner {
        proxy.changeAdmin(newAdmin);
    }

    function upgrade(PUNDIXTokenProxy proxy, address implementation) public onlyOwner {
        proxy.upgradeTo(implementation);
    }

    function upgradeAndCall(
        PUNDIXTokenProxy proxy,
        address implementation,
        bytes memory data
    ) public payable onlyOwner {
        proxy.upgradeToAndCall{value: msg.value}(implementation, data);
    }
}

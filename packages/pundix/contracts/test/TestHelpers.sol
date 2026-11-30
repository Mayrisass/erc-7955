// SPDX-License-Identifier: MIT
pragma solidity ^0.7.6;

import {PUNDIXToken, TokenRecipient} from "../PUNDIXToken.sol";

contract MockTokenRecipient is TokenRecipient {
    address public lastSender;
    uint256 public lastAmount;
    bytes public lastData;
    bool public shouldAccept = true;

    function setShouldAccept(bool accept) external {
        shouldAccept = accept;
    }

    function tokenFallback(
        address _sender,
        uint256 _value,
        bytes calldata _extraData
    ) external override returns (bool) {
        lastSender = _sender;
        lastAmount = _value;
        lastData = _extraData;
        return shouldAccept;
    }
}

/**
 * @dev Simulates non-standard ERC-20 tokens like Mainnet USDT whose `transfer`
 *      returns no boolean value.
 */
contract MockNonStandardERC20 {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function transfer(address to, uint256 amount) external {
        require(balanceOf[msg.sender] >= amount, "insufficient");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }
}

/**
 * @dev Contract that rejects ETH transfers to verify failure handling.
 */
contract MockRejectETH {
    receive() external payable {
        revert("ETH rejected");
    }
}

/**
 * @dev Malicious withdrawal target attempting reentrancy into `withdrawAllETH`.
 */
contract MockReenterETH {
    PUNDIXToken public target;
    bool public attemptedReentry;
    bool public reentrySucceeded;

    constructor(address payable _target) {
        target = PUNDIXToken(_target);
    }

    receive() external payable {
        if (!attemptedReentry) {
            attemptedReentry = true;
            // Attempt to re-enter withdrawAllETH during ETH payout
            // solhint-disable-next-line avoid-low-level-calls
            (bool ok, ) = address(target).call(abi.encodeWithSignature("withdrawAllETH()"));
            reentrySucceeded = ok;
        }
    }
}

/**
 * @dev Upgraded V4 mock contract used in tests to verify seamless upgrades via `PUNDIXProxyAdmin`.
 */
contract PUNDIXTokenV4Mock is PUNDIXToken {
    function version() external pure returns (string memory) {
        return "v4";
    }
}

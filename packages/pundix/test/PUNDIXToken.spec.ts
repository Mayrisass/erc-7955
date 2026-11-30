import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import {
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  type Hex,
  keccak256,
  parseEther,
  parseSignature,
  stringToHex,
} from "viem";
import {
  INITIAL_SUPPLY,
  TOKEN_DECIMALS,
  TOKEN_NAME,
  TOKEN_SYMBOL,
  WALLET_ADDRESS,
} from "../src/index.ts";

describe("PUNDIXToken Hardened Suite & Native Ethereum Withdrawal", async () => {
  const { viem, networkHelpers } = await network.connect();

  async function deployFixture() {
    const publicClient = await viem.getPublicClient();
    const [broadcaster, userA, userB] = await viem.getWalletClients();

    // Impersonate & fund the user's confirmed wallet address on the local simulated EVM
    await networkHelpers.impersonateAccount(WALLET_ADDRESS);
    await networkHelpers.setBalance(WALLET_ADDRESS, parseEther("100"));
    const ownerWallet = await viem.getWalletClient(WALLET_ADDRESS);

    // 1. Deploy standalone implementation (constructor disables standalone initialization)
    const implementation = await viem.deployContract("PUNDIXToken");

    // 2. Deploy dedicated PUNDIXProxyAdmin owned by 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64
    const proxyAdmin = await viem.deployContract("PUNDIXProxyAdmin", [
      WALLET_ADDRESS,
    ]);

    // 3. Deploy PUNDIXTokenProxy with atomic initialization
    const initData = encodeFunctionData({
      abi: implementation.abi,
      functionName: "initializeWithRoles",
      args: [WALLET_ADDRESS, WALLET_ADDRESS, WALLET_ADDRESS],
    });
    const proxy = await viem.deployContract("PUNDIXTokenProxy", [
      implementation.address,
      proxyAdmin.address,
      initData,
    ]);

    // Attach PUNDIXToken bound to ownerWallet (0xD955B7c4Dada4831B4fD0c52818433C3d975cD64)
    const tokenAsOwner = await viem.getContractAt(
      "PUNDIXToken",
      proxy.address,
      { client: { public: publicClient, wallet: ownerWallet } },
    );
    const proxyAdminAsOwner = await viem.getContractAt(
      "PUNDIXProxyAdmin",
      proxyAdmin.address,
      { client: { public: publicClient, wallet: ownerWallet } },
    );

    return {
      publicClient,
      ownerWallet,
      broadcaster,
      userA,
      userB,
      implementation,
      proxyAdmin,
      proxyAdminAsOwner,
      proxy,
      tokenAsOwner,
    };
  }

  it("initializes metadata, exact supply, roles, and withdrawal wallet to 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64", async () => {
    const { tokenAsOwner, proxyAdmin, proxy, implementation } =
      await networkHelpers.loadFixture(deployFixture);

    assert.equal(await tokenAsOwner.read.name(), TOKEN_NAME);
    assert.equal(await tokenAsOwner.read.symbol(), TOKEN_SYMBOL);
    assert.equal(await tokenAsOwner.read.decimals(), TOKEN_DECIMALS);
    assert.equal(await tokenAsOwner.read.totalSupply(), INITIAL_SUPPLY);
    assert.equal(
      await tokenAsOwner.read.balanceOf([WALLET_ADDRESS]),
      INITIAL_SUPPLY,
    );
    assert.equal(
      getAddress(await tokenAsOwner.read.withdrawalRecipient()),
      WALLET_ADDRESS,
    );
    assert.equal(
      getAddress(await tokenAsOwner.read.CONFIGURED_WALLET()),
      WALLET_ADDRESS,
    );

    const defaultAdminRole = await tokenAsOwner.read.DEFAULT_ADMIN_ROLE();
    const adminRole = await tokenAsOwner.read.ADMIN_ROLE();
    assert.equal(
      await tokenAsOwner.read.hasRole([defaultAdminRole, WALLET_ADDRESS]),
      true,
    );
    assert.equal(
      await tokenAsOwner.read.hasRole([adminRole, WALLET_ADDRESS]),
      true,
    );

    assert.equal(getAddress(await proxyAdmin.read.owner()), WALLET_ADDRESS);
    assert.equal(
      getAddress(await proxyAdmin.read.getProxyImplementation([proxy.address])),
      getAddress(implementation.address),
    );
    assert.equal(
      getAddress(await proxyAdmin.read.getProxyAdmin([proxy.address])),
      getAddress(proxyAdmin.address),
    );
  });

  it("locks standalone implementation constructor ([F-05]) and blocks re-initialization on proxy", async () => {
    const { implementation, tokenAsOwner, proxy } =
      await networkHelpers.loadFixture(deployFixture);

    await assert.rejects(
      implementation.write.initialize([WALLET_ADDRESS]),
      /already initialized/,
    );
    await assert.rejects(
      implementation.write.initializeWithRoles([
        WALLET_ADDRESS,
        WALLET_ADDRESS,
        WALLET_ADDRESS,
      ]),
      /already initialized/,
    );
    await assert.rejects(
      tokenAsOwner.write.initialize([WALLET_ADDRESS]),
      /already initialized/,
    );
    await assert.rejects(
      proxy.write.initialize([implementation.address, WALLET_ADDRESS, "0x"]),
      /Proxy: already initialized/,
    );
  });

  it("eliminates Transparent Proxy admin collision ([F-02]) so 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64 can call token admin functions directly", async () => {
    const { tokenAsOwner } = await networkHelpers.loadFixture(deployFixture);

    // Previously on Mainnet V2, the proxy admin was identical to the ADMIN_ROLE wallet,
    // causing direct pause/unpause/transferERCToken calls from that wallet to revert.
    await tokenAsOwner.write.pause();
    assert.equal(await tokenAsOwner.read.paused(), true);

    await tokenAsOwner.write.unpause();
    assert.equal(await tokenAsOwner.read.paused(), false);
  });

  it("accepts ETH deposits via receive() and depositETH(), and withdraws partial & full ETH to 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64", async () => {
    const { publicClient, tokenAsOwner, proxy, userA } =
      await networkHelpers.loadFixture(deployFixture);

    // 1. Plain ETH transfer via receive()
    await userA.sendTransaction({
      to: proxy.address,
      value: parseEther("2.5"),
    });
    assert.equal(await tokenAsOwner.read.ethBalance(), parseEther("2.5"));

    // 2. Explicit depositETH() call
    const tokenAsUserA = await viem.getContractAt(
      "PUNDIXToken",
      proxy.address,
      { client: { public: publicClient, wallet: userA } },
    );
    await tokenAsUserA.write.depositETH({ value: parseEther("1.5") });
    assert.equal(await tokenAsOwner.read.ethBalance(), parseEther("4.0"));

    // Zero-value depositETH reverts
    await assert.rejects(
      tokenAsUserA.write.depositETH({ value: 0n }),
      /zero ETH deposit/,
    );

    // 3. Partial withdrawal of 1.25 ETH to 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64
    // Triggered by a second ADMIN_ROLE operator so gas doesn't affect exact recipient delta check,
    // AND also test direct call by 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64!
    const adminRole = await tokenAsOwner.read.ADMIN_ROLE();
    await tokenAsOwner.write.grantRole([adminRole, userA.account.address]);

    const walletEthBefore = await publicClient.getBalance({
      address: WALLET_ADDRESS,
    });
    await tokenAsUserA.write.withdrawETH([parseEther("1.25")]);
    const walletEthAfterPartial = await publicClient.getBalance({
      address: WALLET_ADDRESS,
    });

    assert.equal(walletEthAfterPartial - walletEthBefore, parseEther("1.25"));
    assert.equal(await tokenAsOwner.read.ethBalance(), parseEther("2.75"));

    // 4. Direct withdrawAllETH() called by 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64 itself
    const txHash = await tokenAsOwner.write.withdrawAllETH();
    const receipt = await publicClient.waitForTransactionReceipt({
      hash: txHash,
    });
    const gasSpent = receipt.gasUsed * receipt.effectiveGasPrice;
    const walletEthAfterSweep = await publicClient.getBalance({
      address: WALLET_ADDRESS,
    });

    assert.equal(await tokenAsOwner.read.ethBalance(), 0n);
    assert.equal(
      walletEthAfterSweep,
      walletEthAfterPartial + parseEther("2.75") - gasSpent,
    );

    // Calling withdrawAllETH when contract holds 0 ETH reverts cleanly
    await assert.rejects(
      tokenAsOwner.write.withdrawAllETH(),
      /no ETH to withdraw/,
    );
  });

  it("blocks unauthorized ETH withdrawals, handles reverting ETH recipients, and prevents reentrancy", async () => {
    const { publicClient, tokenAsOwner, proxy, userA, userB } =
      await networkHelpers.loadFixture(deployFixture);

    await userA.sendTransaction({
      to: proxy.address,
      value: parseEther("3.0"),
    });

    const tokenAsUnauthorized = await viem.getContractAt(
      "PUNDIXToken",
      proxy.address,
      { client: { public: publicClient, wallet: userB } },
    );

    await assert.rejects(
      tokenAsUnauthorized.write.withdrawETH([parseEther("1.0")]),
      /caller must have ADMIN_ROLE/,
    );
    await assert.rejects(
      tokenAsUnauthorized.write.withdrawAllETH(),
      /caller must have ADMIN_ROLE/,
    );
    await assert.rejects(
      tokenAsUnauthorized.write.withdrawETHTo([
        userB.account.address,
        parseEther("1.0"),
      ]),
      /caller must have ADMIN_ROLE/,
    );
    await assert.rejects(
      tokenAsUnauthorized.write.setWithdrawalRecipient([userB.account.address]),
      /must have DEFAULT_ADMIN_ROLE/,
    );

    // Reverting ETH recipient
    const rejectEth = await viem.deployContract("MockRejectETH");
    await assert.rejects(
      tokenAsOwner.write.withdrawETHTo([rejectEth.address, parseEther("1.0")]),
      /unable to send value/,
    );

    // Reentrancy guard verification
    const reenterAttacker = await viem.deployContract("MockReenterETH", [
      proxy.address,
    ]);
    const adminRole = await tokenAsOwner.read.ADMIN_ROLE();
    await tokenAsOwner.write.grantRole([adminRole, reenterAttacker.address]);
    await tokenAsOwner.write.withdrawETHTo([
      reenterAttacker.address,
      parseEther("1.0"),
    ]);

    assert.equal(await reenterAttacker.read.attemptedReentry(), true);
    assert.equal(await reenterAttacker.read.reentrySucceeded(), false);
    assert.equal(await tokenAsOwner.read.ethBalance(), parseEther("2.0"));
  });

  it("rescues non-standard USDT-style ERC-20 tokens ([F-04]) to 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64", async () => {
    const { tokenAsOwner, proxy } =
      await networkHelpers.loadFixture(deployFixture);

    const usdtMock = await viem.deployContract("MockNonStandardERC20");
    await usdtMock.write.mint([proxy.address, 1_000_000_000n]);

    // Partial rescue via transferERCToken
    await tokenAsOwner.write.transferERCToken([
      usdtMock.address,
      WALLET_ADDRESS,
      400_000_000n,
    ]);
    assert.equal(await usdtMock.read.balanceOf([WALLET_ADDRESS]), 400_000_000n);

    // Full sweep via withdrawAllERCToken -> 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64
    await tokenAsOwner.write.withdrawAllERCToken([usdtMock.address]);
    assert.equal(
      await usdtMock.read.balanceOf([WALLET_ADDRESS]),
      1_000_000_000n,
    );
    assert.equal(await usdtMock.read.balanceOf([proxy.address]), 0n);
  });

  it("fixes transferAndCall sender balance & contract recipient checks ([F-01])", async () => {
    const { tokenAsOwner, userA } =
      await networkHelpers.loadFixture(deployFixture);

    const recipientContract = await viem.deployContract("MockTokenRecipient");
    // Recipient starts with 0 PUNDIX balance (which broke V1/V2 transferAndCall!)
    assert.equal(
      await tokenAsOwner.read.balanceOf([recipientContract.address]),
      0n,
    );

    const payload: Hex = "0xcafe";
    const sendAmount = parseEther("500");
    await tokenAsOwner.write.transferAndCall([
      recipientContract.address,
      sendAmount,
      payload,
    ]);

    assert.equal(
      await tokenAsOwner.read.balanceOf([recipientContract.address]),
      sendAmount,
    );
    assert.equal(
      getAddress(await recipientContract.read.lastSender()),
      WALLET_ADDRESS,
    );
    assert.equal(await recipientContract.read.lastAmount(), sendAmount);
    assert.equal(await recipientContract.read.lastData(), payload);

    // Calling transferAndCall with an EOA reverts with clear message
    await assert.rejects(
      tokenAsOwner.write.transferAndCall([
        userA.account.address,
        parseEther("1"),
        "0x",
      ]),
      /recipient is not a contract/,
    );

    // Rejecting callback rolls back token transfer
    await recipientContract.write.setShouldAccept([false]);
    await assert.rejects(
      tokenAsOwner.write.transferAndCall([
        recipientContract.address,
        parseEther("1"),
        "0x",
      ]),
      /tokenFallback rejected/,
    );
  });

  it("aligns EIP-2612 DOMAIN_SEPARATOR name with ERC20.name() ('Pundi X Token') ([F-03])", async () => {
    const { publicClient, tokenAsOwner, proxy, userA, userB } =
      await networkHelpers.loadFixture(deployFixture);

    const chainId = await publicClient.getChainId();
    const typeHash = keccak256(
      stringToHex(
        "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)",
      ),
    );
    const expectedDomainSeparator = keccak256(
      encodeAbiParameters(
        [
          { type: "bytes32" },
          { type: "bytes32" },
          { type: "bytes32" },
          { type: "uint256" },
          { type: "address" },
        ],
        [
          typeHash,
          keccak256(stringToHex(TOKEN_NAME)),
          keccak256(stringToHex("1")),
          BigInt(chainId),
          proxy.address,
        ],
      ),
    );

    assert.equal(
      await tokenAsOwner.read.DOMAIN_SEPARATOR(),
      expectedDomainSeparator,
    );

    // Fund userA with tokens and execute a real EIP-2612 permit signature
    const allowanceValue = parseEther("250");
    await tokenAsOwner.write.transfer([userA.account.address, allowanceValue]);

    const nonce = await tokenAsOwner.read.nonces([userA.account.address]);
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);

    const sig = await userA.signTypedData({
      domain: {
        name: TOKEN_NAME,
        version: "1",
        chainId,
        verifyingContract: proxy.address,
      },
      types: {
        Permit: [
          { name: "owner", type: "address" },
          { name: "spender", type: "address" },
          { name: "value", type: "uint256" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "Permit",
      message: {
        owner: userA.account.address,
        spender: userB.account.address,
        value: allowanceValue,
        nonce,
        deadline,
      },
    });

    const { v, r, s } = parseSignature(sig);
    await tokenAsOwner.write.permit([
      userA.account.address,
      userB.account.address,
      allowanceValue,
      deadline,
      Number(v),
      r,
      s,
    ]);

    assert.equal(
      await tokenAsOwner.read.allowance([
        userA.account.address,
        userB.account.address,
      ]),
      allowanceValue,
    );
    assert.equal(await tokenAsOwner.read.nonces([userA.account.address]), 1n);
  });

  it("enforces blacklist on both transfers and approvals ([F-06]) and supports burn & emergency ETH rescue while paused", async () => {
    const { publicClient, tokenAsOwner, proxy, userA, userB } =
      await networkHelpers.loadFixture(deployFixture);

    await tokenAsOwner.write.transfer([
      userA.account.address,
      parseEther("100"),
    ]);
    await tokenAsOwner.write.blacklist([[userA.account.address]]);
    assert.equal(
      await tokenAsOwner.read.isBlacklisted([userA.account.address]),
      true,
    );

    const tokenAsUserA = await viem.getContractAt(
      "PUNDIXToken",
      proxy.address,
      { client: { public: publicClient, wallet: userA } },
    );

    // Blocked from transferring and approving while blacklisted
    await assert.rejects(
      tokenAsUserA.write.transfer([userB.account.address, parseEther("10")]),
      /blacklisted/,
    );
    await assert.rejects(
      tokenAsUserA.write.approve([userB.account.address, parseEther("10")]),
      /blacklisted/,
    );
    await assert.rejects(
      tokenAsOwner.write.approve([userA.account.address, parseEther("10")]),
      /blacklisted spender/,
    );

    // Unblacklisting restores transfer & burn capability
    await tokenAsOwner.write.unBlacklist([[userA.account.address]]);
    await tokenAsUserA.write.burn([parseEther("25")]);
    assert.equal(
      await tokenAsOwner.read.totalSupply(),
      INITIAL_SUPPLY - parseEther("25"),
    );

    // Pausing halts token transfers, while still allowing emergency ETH withdrawal to 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64
    await userB.sendTransaction({ to: proxy.address, value: parseEther("1") });
    await tokenAsOwner.write.pause();
    await assert.rejects(
      tokenAsUserA.write.transfer([userB.account.address, parseEther("1")]),
      /token transfer while paused/,
    );
    await tokenAsOwner.write.withdrawAllETH();
    assert.equal(await tokenAsOwner.read.ethBalance(), 0n);
  });

  it("upgrades seamlessly through PUNDIXProxyAdmin while preserving all state", async () => {
    const {
      publicClient,
      ownerWallet,
      tokenAsOwner,
      proxyAdminAsOwner,
      proxy,
      userA,
    } = await networkHelpers.loadFixture(deployFixture);

    await userA.sendTransaction({
      to: proxy.address,
      value: parseEther("0.75"),
    });
    await tokenAsOwner.write.blacklist([[userA.account.address]]);

    const v4Impl = await viem.deployContract("PUNDIXTokenV4Mock");
    await proxyAdminAsOwner.write.upgrade([proxy.address, v4Impl.address]);

    const upgraded = await viem.getContractAt(
      "PUNDIXTokenV4Mock",
      proxy.address,
      { client: { public: publicClient, wallet: ownerWallet } },
    );

    assert.equal(await upgraded.read.version(), "v4");
    assert.equal(
      await upgraded.read.balanceOf([WALLET_ADDRESS]),
      INITIAL_SUPPLY,
    );
    assert.equal(await upgraded.read.ethBalance(), parseEther("0.75"));
    assert.equal(
      await upgraded.read.isBlacklisted([userA.account.address]),
      true,
    );
    assert.equal(
      getAddress(await upgraded.read.withdrawalRecipient()),
      WALLET_ADDRESS,
    );
  });
});

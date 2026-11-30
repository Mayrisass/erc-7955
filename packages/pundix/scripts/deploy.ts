import assert from "node:assert/strict";
import { network } from "hardhat";
import { encodeFunctionData, formatEther, formatUnits, getAddress } from "viem";
import { buildMissingKeyHelpMessage } from "../src/env.ts";
import {
  getExplorerBaseUrl,
  INITIAL_SUPPLY,
  saveDeploymentRecord,
  TOKEN_DECIMALS,
  TOKEN_NAME,
  TOKEN_SYMBOL,
  WALLET_ADDRESS,
} from "../src/index.ts";

async function main() {
  const connection = await network.connect();
  const { viem, networkName } = connection;
  const publicClient = await viem.getPublicClient();
  const [deployerWallet] = await viem.getWalletClients();
  if (!deployerWallet) {
    throw new Error(buildMissingKeyHelpMessage(networkName));
  }
  const chainId = await publicClient.getChainId();

  const targetWallet = getAddress(WALLET_ADDRESS);
  const deployerAddress = getAddress(deployerWallet.account.address);

  // On Mainnet / Sepolia, verify that the broadcasting signer matches the configured wallet
  // unless ALLOW_SEPARATE_DEPLOYER=1 is explicitly set.
  if (
    (chainId === 1 || chainId === 11155111) &&
    deployerAddress !== targetWallet &&
    process.env.ALLOW_SEPARATE_DEPLOYER !== "1"
  ) {
    throw new Error(
      `Connected signer (${deployerAddress}) does not match configured wallet (${targetWallet}). ` +
        `Provide the private key for ${targetWallet} in DEPLOYER_PRIVATE_KEY (or set ALLOW_SEPARATE_DEPLOYER=1 if deploying from a separate broadcaster).`,
    );
  }

  const deployerEth = await publicClient.getBalance({
    address: deployerAddress,
  });
  console.log("============================================================");
  console.log("PUNDIX Hardened Suite Deployment");
  console.log("============================================================");
  console.log(
    `Network                  : ${networkName} (chainId: ${chainId})`,
  );
  console.log(
    `Broadcaster              : ${deployerAddress} (${formatEther(deployerEth)} ETH)`,
  );
  console.log(`Owner & Withdrawal Wallet: ${targetWallet}`);
  console.log("------------------------------------------------------------");

  // 1. Deploy PUNDIXToken implementation (constructor locks standalone storage)
  console.log("[1/3] Deploying PUNDIXToken logic implementation...");
  const implementation = await viem.deployContract("PUNDIXToken");
  console.log(`      PUNDIXToken implementation : ${implementation.address}`);

  // 2. Deploy dedicated PUNDIXProxyAdmin owned by 0xD955B7c4Dada4831B4fD0c52818433C3d975cD64
  console.log("[2/3] Deploying PUNDIXProxyAdmin...");
  const proxyAdmin = await viem.deployContract("PUNDIXProxyAdmin", [
    targetWallet,
  ]);
  console.log(`      PUNDIXProxyAdmin           : ${proxyAdmin.address}`);

  // 3. Encode atomic initialization calldata and deploy PUNDIXTokenProxy
  const initData = encodeFunctionData({
    abi: implementation.abi,
    functionName: "initializeWithRoles",
    args: [targetWallet, targetWallet, targetWallet],
  });

  console.log("[3/3] Deploying PUNDIXTokenProxy with atomic initialization...");
  const proxy = await viem.deployContract("PUNDIXTokenProxy", [
    implementation.address,
    proxyAdmin.address,
    initData,
  ]);
  console.log(`      PUNDIXTokenProxy           : ${proxy.address}`);

  // Attach PUNDIXToken ABI to the proxy address and verify full state
  const token = await viem.getContractAt("PUNDIXToken", proxy.address);

  const [
    onChainName,
    onChainSymbol,
    onChainDecimals,
    onChainSupply,
    walletBalance,
    withdrawalRecipient,
    defaultAdminRole,
    adminRole,
    proxyImpl,
    proxyAdm,
    proxyAdminOwner,
  ] = await Promise.all([
    token.read.name(),
    token.read.symbol(),
    token.read.decimals(),
    token.read.totalSupply(),
    token.read.balanceOf([targetWallet]),
    token.read.withdrawalRecipient(),
    token.read.DEFAULT_ADMIN_ROLE(),
    token.read.ADMIN_ROLE(),
    proxyAdmin.read.getProxyImplementation([proxy.address]),
    proxyAdmin.read.getProxyAdmin([proxy.address]),
    proxyAdmin.read.owner(),
  ]);

  const [hasDefaultAdmin, hasAdminRole] = await Promise.all([
    token.read.hasRole([defaultAdminRole, targetWallet]),
    token.read.hasRole([adminRole, targetWallet]),
  ]);

  assert.equal(onChainName, TOKEN_NAME, "Token name mismatch");
  assert.equal(onChainSymbol, TOKEN_SYMBOL, "Token symbol mismatch");
  assert.equal(onChainDecimals, TOKEN_DECIMALS, "Token decimals mismatch");
  assert.equal(onChainSupply, INITIAL_SUPPLY, "Initial supply mismatch");
  assert.equal(
    walletBalance,
    INITIAL_SUPPLY,
    "Initial wallet balance mismatch",
  );
  assert.equal(
    getAddress(withdrawalRecipient),
    targetWallet,
    "Withdrawal recipient mismatch",
  );
  assert.equal(hasDefaultAdmin, true, "Missing DEFAULT_ADMIN_ROLE");
  assert.equal(hasAdminRole, true, "Missing ADMIN_ROLE");
  assert.equal(
    getAddress(proxyImpl),
    getAddress(implementation.address),
    "Proxy implementation pointer mismatch",
  );
  assert.equal(
    getAddress(proxyAdm),
    getAddress(proxyAdmin.address),
    "Proxy admin pointer mismatch",
  );
  assert.equal(
    getAddress(proxyAdminOwner),
    targetWallet,
    "PUNDIXProxyAdmin owner mismatch",
  );

  console.log("------------------------------------------------------------");
  console.log("Post-Deployment Verification Passed");
  console.log(
    `  Name / Symbol / Decimals : ${onChainName} (${onChainSymbol}), ${onChainDecimals}`,
  );
  console.log(
    `  Initial Supply Minted    : ${formatUnits(onChainSupply, TOKEN_DECIMALS)} ${TOKEN_SYMBOL} -> ${targetWallet}`,
  );
  console.log(`  ETH Withdrawal Recipient : ${withdrawalRecipient}`);
  console.log(`  PUNDIXProxyAdmin Owner   : ${proxyAdminOwner}`);

  const explorer = getExplorerBaseUrl(chainId);
  if (explorer) {
    console.log(
      `  Explorer (Proxy)         : ${explorer}/address/${proxy.address}`,
    );
    console.log(
      `  Explorer (Implementation): ${explorer}/address/${implementation.address}`,
    );
    console.log(
      `  Explorer (ProxyAdmin)    : ${explorer}/address/${proxyAdmin.address}`,
    );
  }

  if (
    chainId === 1 ||
    chainId === 11155111 ||
    process.env.SAVE_LOCAL_DEPLOYMENT === "1"
  ) {
    const manifestPath = saveDeploymentRecord({
      network: networkName,
      chainId,
      proxyAddress: getAddress(proxy.address),
      implementationAddress: getAddress(implementation.address),
      proxyAdminAddress: getAddress(proxyAdmin.address),
      ownerAndWithdrawalWallet: targetWallet,
      tokenName: onChainName,
      tokenSymbol: onChainSymbol,
      initialSupplyWei: onChainSupply.toString(),
      deployedAt: new Date().toISOString(),
    });
    console.log(`  Saved Manifest           : ${manifestPath}`);
  }
  console.log("============================================================");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

import { network } from "hardhat";
import { getAddress, type Hex, isAddress } from "viem";
import { buildMissingKeyHelpMessage } from "../src/env.ts";
import {
  getExplorerBaseUrl,
  loadDeploymentRecord,
  WALLET_ADDRESS,
} from "../src/index.ts";

function resolveProxyAddress(networkName: string) {
  const envProxy = process.env.PROXY_ADDRESS?.trim();
  if (envProxy) {
    if (!isAddress(envProxy)) {
      throw new Error(`Invalid PROXY_ADDRESS: ${envProxy}`);
    }
    return getAddress(envProxy);
  }
  return getAddress(loadDeploymentRecord(networkName).proxyAddress);
}

async function main() {
  const tokenAddrRaw = process.env.TOKEN_ADDRESS?.trim();
  if (!tokenAddrRaw || !isAddress(tokenAddrRaw)) {
    throw new Error(
      "Set TOKEN_ADDRESS=<0x... ERC20 contract address> to rescue/withdraw ERC-20 tokens.",
    );
  }
  const erc20Address = getAddress(tokenAddrRaw);

  const { viem, networkName } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const [adminClient] = await viem.getWalletClients();
  if (!adminClient) {
    throw new Error(buildMissingKeyHelpMessage(networkName));
  }
  const chainId = await publicClient.getChainId();

  const proxyAddress = resolveProxyAddress(networkName);
  const configuredWallet = getAddress(WALLET_ADDRESS);
  const signerAddress = getAddress(adminClient.account.address);

  const token = await viem.getContractAt("PUNDIXToken", proxyAddress);
  const adminRole = await token.read.ADMIN_ROLE();
  const hasAdmin = await token.read.hasRole([adminRole, signerAddress]);
  if (!hasAdmin) {
    throw new Error(
      `Signer ${signerAddress} does not hold ADMIN_ROLE on ${proxyAddress}.`,
    );
  }

  const explicitAmountRaw = process.env.TOKEN_AMOUNT_WEI?.trim();
  let txHash: Hex;
  if (explicitAmountRaw) {
    const amountWei = BigInt(explicitAmountRaw);
    console.log(
      `Withdrawing ${amountWei} wei of ERC-20 (${erc20Address}) from ${proxyAddress} -> ${configuredWallet}...`,
    );
    txHash = await token.write.transferERCToken(
      [erc20Address, configuredWallet, amountWei],
      { account: adminClient.account },
    );
  } else {
    console.log(
      `Sweeping full balance of ERC-20 (${erc20Address}) from ${proxyAddress} -> ${configuredWallet}...`,
    );
    txHash = await token.write.withdrawAllERCToken([erc20Address], {
      account: adminClient.account,
    });
  }

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
  });
  console.log(
    `ERC-20 withdrawal confirmed in block ${receipt.blockNumber}: ${txHash}`,
  );

  const explorer = getExplorerBaseUrl(chainId);
  if (explorer) {
    console.log(`Explorer Link: ${explorer}/tx/${txHash}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

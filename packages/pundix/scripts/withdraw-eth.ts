import { network } from "hardhat";
import { formatEther, getAddress, type Hex, isAddress, parseEther } from "viem";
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

  const [contractEthBefore, recipientOnChain, adminRole] = await Promise.all([
    token.read.ethBalance(),
    token.read.withdrawalRecipient(),
    token.read.ADMIN_ROLE(),
  ]);

  const hasAdmin = await token.read.hasRole([adminRole, signerAddress]);
  if (!hasAdmin) {
    throw new Error(
      `Signer ${signerAddress} does not hold ADMIN_ROLE on PUNDIXTokenProxy ${proxyAddress}. ` +
        `Connect with ${configuredWallet} in DEPLOYER_PRIVATE_KEY.`,
    );
  }

  if (getAddress(recipientOnChain) !== configuredWallet) {
    throw new Error(
      `On-chain withdrawalRecipient (${recipientOnChain}) differs from expected wallet (${configuredWallet}).`,
    );
  }

  if (contractEthBefore === 0n) {
    console.log(
      `PUNDIXTokenProxy (${proxyAddress}) currently holds 0 ETH on ${networkName}. Nothing to withdraw.`,
    );
    return;
  }

  const recipientBalanceBefore = await publicClient.getBalance({
    address: configuredWallet,
  });

  const requestedEth = process.env.WITHDRAW_AMOUNT_ETH?.trim();
  const amountToWithdraw = requestedEth
    ? parseEther(requestedEth)
    : contractEthBefore;

  if (amountToWithdraw <= 0n || amountToWithdraw > contractEthBefore) {
    throw new Error(
      `Requested withdrawal (${formatEther(amountToWithdraw)} ETH) is invalid for contract balance (${formatEther(contractEthBefore)} ETH).`,
    );
  }

  console.log("============================================================");
  console.log("PUNDIX Native Ethereum Withdrawal");
  console.log("============================================================");
  console.log(
    `Network                   : ${networkName} (chainId: ${chainId})`,
  );
  console.log(`Proxy Contract            : ${proxyAddress}`);
  console.log(`Admin Signer              : ${signerAddress}`);
  console.log(`Withdrawal Wallet         : ${configuredWallet}`);
  console.log(
    `Contract ETH (Before)     : ${formatEther(contractEthBefore)} ETH`,
  );
  console.log(
    `Wallet ETH (Before)       : ${formatEther(recipientBalanceBefore)} ETH`,
  );
  console.log(
    `Withdrawing               : ${formatEther(amountToWithdraw)} ETH`,
  );
  console.log("------------------------------------------------------------");

  let txHash: Hex;
  if (requestedEth) {
    txHash = await token.write.withdrawETH([amountToWithdraw], {
      account: adminClient.account,
    });
  } else {
    txHash = await token.write.withdrawAllETH({
      account: adminClient.account,
    });
  }

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
  });
  const [contractEthAfter, recipientBalanceAfter] = await Promise.all([
    token.read.ethBalance(),
    publicClient.getBalance({ address: configuredWallet }),
  ]);

  console.log(`Transaction Hash          : ${txHash}`);
  console.log(`Block Number              : ${receipt.blockNumber}`);
  console.log(
    `Contract ETH (After)      : ${formatEther(contractEthAfter)} ETH`,
  );
  console.log(
    `Wallet ETH (After)        : ${formatEther(recipientBalanceAfter)} ETH`,
  );

  const explorer = getExplorerBaseUrl(chainId);
  if (explorer) {
    console.log(`Explorer Link             : ${explorer}/tx/${txHash}`);
  }
  console.log("============================================================");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

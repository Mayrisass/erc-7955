import assert from "node:assert/strict";
import { network } from "hardhat";
import { getAddress } from "viem";
import { buildMissingKeyHelpMessage } from "../src/env.ts";
import {
  getExplorerBaseUrl,
  loadDeploymentRecord,
  saveDeploymentRecord,
  WALLET_ADDRESS,
} from "../src/index.ts";

async function main() {
  const { viem, networkName } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const [ownerClient] = await viem.getWalletClients();
  if (!ownerClient) {
    throw new Error(buildMissingKeyHelpMessage(networkName));
  }
  const chainId = await publicClient.getChainId();

  const record = loadDeploymentRecord(networkName);
  const proxyAddress = getAddress(record.proxyAddress);
  const proxyAdminAddress = getAddress(record.proxyAdminAddress);
  const configuredWallet = getAddress(WALLET_ADDRESS);
  const signerAddress = getAddress(ownerClient.account.address);

  const proxyAdmin = await viem.getContractAt(
    "PUNDIXProxyAdmin",
    proxyAdminAddress,
  );
  const currentOwner = getAddress(await proxyAdmin.read.owner());
  if (signerAddress !== currentOwner) {
    throw new Error(
      `Connected signer (${signerAddress}) is not the PUNDIXProxyAdmin owner (${currentOwner}). ` +
        `Expected wallet: ${configuredWallet}.`,
    );
  }

  const previousImpl = await proxyAdmin.read.getProxyImplementation([
    proxyAddress,
  ]);
  console.log("============================================================");
  console.log("PUNDIX Proxy Upgrade");
  console.log("============================================================");
  console.log(`Network                 : ${networkName} (chainId: ${chainId})`);
  console.log(`Proxy                   : ${proxyAddress}`);
  console.log(`PUNDIXProxyAdmin        : ${proxyAdminAddress}`);
  console.log(`Previous Implementation : ${previousImpl}`);

  const newImplementation = await viem.deployContract("PUNDIXToken");
  console.log(`New Implementation      : ${newImplementation.address}`);

  const txHash = await proxyAdmin.write.upgrade(
    [proxyAddress, newImplementation.address],
    { account: ownerClient.account },
  );
  await publicClient.waitForTransactionReceipt({ hash: txHash });

  const updatedImpl = await proxyAdmin.read.getProxyImplementation([
    proxyAddress,
  ]);
  assert.equal(
    getAddress(updatedImpl),
    getAddress(newImplementation.address),
    "Upgrade verification failed",
  );

  saveDeploymentRecord({
    ...record,
    implementationAddress: getAddress(newImplementation.address),
    deployedAt: new Date().toISOString(),
  });

  console.log(`Upgrade Tx Hash         : ${txHash}`);
  const explorer = getExplorerBaseUrl(chainId);
  if (explorer) {
    console.log(`Explorer Link           : ${explorer}/tx/${txHash}`);
  }
  console.log("============================================================");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

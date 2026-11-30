import { network } from "hardhat";
import { formatEther, formatUnits, getAddress, isAddress } from "viem";
import {
  loadDeploymentRecord,
  TOKEN_DECIMALS,
  WALLET_ADDRESS,
} from "../src/index.ts";

async function main() {
  const { viem, networkName } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  const envProxy = process.env.PROXY_ADDRESS?.trim();
  const record =
    envProxy && isAddress(envProxy)
      ? undefined
      : loadDeploymentRecord(networkName);
  const proxyAddress =
    envProxy && isAddress(envProxy)
      ? getAddress(envProxy)
      : getAddress((record ?? loadDeploymentRecord(networkName)).proxyAddress);
  const configuredWallet = getAddress(WALLET_ADDRESS);

  const token = await viem.getContractAt("PUNDIXToken", proxyAddress);

  const [
    name,
    symbol,
    totalSupply,
    paused,
    contractEth,
    withdrawalRecipient,
    walletTokenBal,
    walletEthBal,
    adminRole,
    defaultAdminRole,
  ] = await Promise.all([
    token.read.name(),
    token.read.symbol(),
    token.read.totalSupply(),
    token.read.paused(),
    token.read.ethBalance(),
    token.read.withdrawalRecipient(),
    token.read.balanceOf([configuredWallet]),
    publicClient.getBalance({ address: configuredWallet }),
    token.read.ADMIN_ROLE(),
    token.read.DEFAULT_ADMIN_ROLE(),
  ]);

  const [hasAdmin, hasDefaultAdmin] = await Promise.all([
    token.read.hasRole([adminRole, configuredWallet]),
    token.read.hasRole([defaultAdminRole, configuredWallet]),
  ]);

  console.log("============================================================");
  console.log(`PUNDIX Live Status (${networkName}, chainId: ${chainId})`);
  console.log("============================================================");
  console.log(`Proxy Address             : ${proxyAddress}`);
  if (record) {
    console.log(`Implementation Address    : ${record.implementationAddress}`);
    console.log(`PUNDIXProxyAdmin Address  : ${record.proxyAdminAddress}`);
  }
  console.log(`Token                     : ${name} (${symbol})`);
  console.log(
    `Total Supply              : ${formatUnits(totalSupply, TOKEN_DECIMALS)} ${symbol}`,
  );
  console.log(`Paused                    : ${paused}`);
  console.log(`Contract ETH Balance      : ${formatEther(contractEth)} ETH`);
  console.log(`Withdrawal Recipient      : ${withdrawalRecipient}`);
  console.log("------------------------------------------------------------");
  console.log(`Configured Wallet         : ${configuredWallet}`);
  console.log(`  Wallet ETH Balance      : ${formatEther(walletEthBal)} ETH`);
  console.log(
    `  Wallet ${symbol} Balance   : ${formatUnits(walletTokenBal, TOKEN_DECIMALS)} ${symbol}`,
  );
  console.log(`  Has DEFAULT_ADMIN_ROLE  : ${hasDefaultAdmin}`);
  console.log(`  Has ADMIN_ROLE          : ${hasAdmin}`);
  console.log("============================================================");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

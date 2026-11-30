import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Address } from "viem";

/**
 * Confirmed wallet address for:
 *  - Initial PUNDIX token supply minting
 *  - Token DEFAULT_ADMIN_ROLE & ADMIN_ROLE ownership
 *  - PUNDIXProxyAdmin upgrade ownership
 *  - Native ETH & rescued ERC-20 withdrawals
 */
export const WALLET_ADDRESS =
  "0xD955B7c4Dada4831B4fD0c52818433C3d975cD64" as const satisfies Address;

export const TOKEN_NAME = "Pundi X Token" as const;
export const TOKEN_SYMBOL = "PUNDIX" as const;
export const TOKEN_DECIMALS = 18 as const;
export const INITIAL_SUPPLY = 258_498_693_019_069_996_455_928_086n;

export interface DeploymentRecord {
  network: string;
  chainId: number;
  proxyAddress: Address;
  implementationAddress: Address;
  proxyAdminAddress: Address;
  ownerAndWithdrawalWallet: Address;
  tokenName: string;
  tokenSymbol: string;
  initialSupplyWei: string;
  deployedAt: string;
}

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export function getDeploymentPath(networkName: string): string {
  return path.join(PACKAGE_ROOT, "deployments", `${networkName}.json`);
}

export function saveDeploymentRecord(record: DeploymentRecord): string {
  const filePath = getDeploymentPath(record.network);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return filePath;
}

export function loadDeploymentRecord(networkName: string): DeploymentRecord {
  const filePath = getDeploymentPath(networkName);
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `No deployment manifest found at ${filePath}. Deploy first or set PROXY_ADDRESS in your environment.`,
    );
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as DeploymentRecord;
}

export function getExplorerBaseUrl(chainId: number): string | undefined {
  switch (chainId) {
    case 1:
      return "https://etherscan.io";
    case 11155111:
      return "https://sepolia.etherscan.io";
    default:
      return undefined;
  }
}

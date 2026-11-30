import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Hex, isHex } from "viem";
import { WALLET_ADDRESS } from "./index.ts";

export const DEFAULT_MAINNET_RPC_URL = "https://ethereum-rpc.publicnode.com";
export const DEFAULT_SEPOLIA_RPC_URL =
  "https://ethereum-sepolia-rpc.publicnode.com";

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const REPO_ROOT = path.resolve(PACKAGE_ROOT, "..", "..");

function parseEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) {
    return;
  }
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) {
      continue;
    }
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1).trim();
    }
    if (process.env[key] === undefined || process.env[key] === "") {
      process.env[key] = value;
    }
  }
}

/**
 * Automatically loads `.env` from `packages/pundix/.env` and repo root `.env`
 * across Windows PowerShell, Command Prompt, macOS, and Linux.
 */
export function loadDotEnvFiles(): void {
  parseEnvFile(path.join(PACKAGE_ROOT, ".env"));
  parseEnvFile(path.join(REPO_ROOT, ".env"));
}

function isPlaceholderUrl(url: string | undefined): boolean {
  if (!url) {
    return true;
  }
  const trimmed = url.trim();
  return (
    trimmed === "" ||
    trimmed.includes("...") ||
    trimmed.includes("<") ||
    !trimmed.startsWith("http")
  );
}

export function resolveRpcUrl(
  envVarName: "MAINNET_RPC_URL" | "SEPOLIA_RPC_URL",
  fallbackUrl: string,
): string {
  loadDotEnvFiles();
  const raw = process.env[envVarName]?.trim();
  return isPlaceholderUrl(raw) ? fallbackUrl : (raw as string);
}

/**
 * Normalizes a private key from `.env` or environment variables:
 * - Accepts 64-char hex keys with or without `0x` prefix (e.g. exported from MetaMask).
 * - Returns `undefined` when unset or left as a placeholder like `"0x..."`.
 */
export function resolveDeployerPrivateKey(): Hex | undefined {
  loadDotEnvFiles();
  const raw = process.env.DEPLOYER_PRIVATE_KEY?.trim();
  if (!raw || raw.includes("...") || raw.includes("<")) {
    return undefined;
  }
  const normalized = raw.startsWith("0x") ? raw : `0x${raw}`;
  if (!isHex(normalized) || normalized.length !== 66) {
    throw new Error(
      "DEPLOYER_PRIVATE_KEY must be a 64-character hexadecimal private key (with or without 0x prefix). " +
        "Run `npm run pundix:configure` to set it interactively.",
    );
  }
  return normalized;
}

export function buildMissingKeyHelpMessage(networkName: string): string {
  return [
    `No valid DEPLOYER_PRIVATE_KEY configured for network "${networkName}".`,
    "",
    "Choose either option below (works in Windows PowerShell):",
    "  Option A — Interactive setup (recommended, saves to gitignored packages/pundix/.env):",
    "    npm run pundix:configure",
    "",
    "  Option B — Set in your current Windows PowerShell window:",
    `    $env:DEPLOYER_PRIVATE_KEY = "<paste-real-64-hex-private-key-for-${WALLET_ADDRESS}>"`,
  ].join("\n");
}

import fs from "node:fs";
import path from "node:path";
import { stdin as input, stdout as output } from "node:process";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { getAddress, isHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const WALLET_ADDRESS = "0xD955B7c4Dada4831B4fD0c52818433C3d975cD64";
const DEFAULT_MAINNET_RPC_URL = "https://ethereum-rpc.publicnode.com";
const DEFAULT_SEPOLIA_RPC_URL = "https://ethereum-sepolia-rpc.publicnode.com";

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const ENV_FILE = path.join(PACKAGE_ROOT, ".env");

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    console.log("============================================================");
    console.log(
      "PUNDIX Environment Setup (Windows PowerShell / macOS / Linux)",
    );
    console.log("============================================================");
    console.log(`Configured Wallet: ${WALLET_ADDRESS}`);
    console.log(
      "Your settings will be saved locally to packages/pundix/.env (ignored by Git).",
    );
    console.log("------------------------------------------------------------");

    const rawKey = (
      await rl.question(
        `1) Paste private key for ${WALLET_ADDRESS} (with or without 0x): `,
      )
    )
      .trim()
      .replace(/^["']|["']$/gu, "");

    if (!rawKey || rawKey.includes("...")) {
      throw new Error(
        "Please paste your real 64-character hex private key (not '0x...').",
      );
    }

    const normalizedKey = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;
    if (!isHex(normalizedKey) || normalizedKey.length !== 66) {
      throw new Error(
        `Invalid private key length (${rawKey.length} chars). Expected 64 hex characters (or 66 with 0x).`,
      );
    }

    const derived = getAddress(privateKeyToAccount(normalizedKey).address);
    if (derived !== getAddress(WALLET_ADDRESS)) {
      console.warn(
        `\nWARNING: The key you entered corresponds to ${derived}, which differs from ${WALLET_ADDRESS}.`,
      );
      const confirm = (
        await rl.question(
          "Continue saving anyway with ALLOW_SEPARATE_DEPLOYER=1? (y/N): ",
        )
      )
        .trim()
        .toLowerCase();
      if (confirm !== "y" && confirm !== "yes") {
        console.log("Aborted. Nothing was written.");
        process.exitCode = 1;
        return;
      }
    } else {
      console.log(`   Verified: key matches ${WALLET_ADDRESS}`);
    }

    const sepoliaRpcInput = (
      await rl.question(
        `2) Sepolia RPC URL [press Enter for default ${DEFAULT_SEPOLIA_RPC_URL}]: `,
      )
    ).trim();
    const mainnetRpcInput = (
      await rl.question(
        `3) Mainnet RPC URL [press Enter for default ${DEFAULT_MAINNET_RPC_URL}]: `,
      )
    ).trim();

    const sepoliaRpc = sepoliaRpcInput || DEFAULT_SEPOLIA_RPC_URL;
    const mainnetRpc = mainnetRpcInput || DEFAULT_MAINNET_RPC_URL;
    const separateFlag =
      derived !== getAddress(WALLET_ADDRESS)
        ? "\nALLOW_SEPARATE_DEPLOYER=1\n"
        : "";

    const envContents = [
      `WALLET_ADDRESS=${WALLET_ADDRESS}`,
      `SEPOLIA_RPC_URL=${sepoliaRpc}`,
      `MAINNET_RPC_URL=${mainnetRpc}`,
      `DEPLOYER_PRIVATE_KEY=${normalizedKey}${separateFlag}`,
      "",
    ].join("\n");

    fs.writeFileSync(ENV_FILE, envContents, { encoding: "utf8", mode: 0o600 });
    console.log("------------------------------------------------------------");
    console.log(`Saved configuration to: ${ENV_FILE}`);
    console.log("You can now run directly in PowerShell:");
    console.log("  npm run pundix:deploy:sepolia");
    console.log("  npm run pundix:deploy:mainnet");
    console.log("  npm run pundix:withdraw:eth:sepolia");
    console.log("  npm run pundix:withdraw:eth:mainnet");
    console.log("============================================================");
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(`\nSetup error: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
});

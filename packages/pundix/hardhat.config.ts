import toolbox from "@nomicfoundation/hardhat-toolbox-viem";
import type { HardhatUserConfig } from "hardhat/config";
import {
  DEFAULT_MAINNET_RPC_URL,
  DEFAULT_SEPOLIA_RPC_URL,
  loadDotEnvFiles,
  resolveDeployerPrivateKey,
  resolveRpcUrl,
} from "./src/env.ts";
import { WALLET_ADDRESS } from "./src/index.ts";

loadDotEnvFiles();

const privateKey = resolveDeployerPrivateKey();
const liveAccounts = privateKey ? [privateKey] : "remote";

const config: HardhatUserConfig = {
  plugins: [toolbox],
  paths: {
    artifacts: "build/artifacts",
    cache: "build/cache",
  },
  solidity: {
    version: "0.7.6",
    preferWasm: true,
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    sepolia: {
      type: "http",
      chainType: "l1",
      chainId: 11155111,
      url: resolveRpcUrl("SEPOLIA_RPC_URL", DEFAULT_SEPOLIA_RPC_URL),
      accounts: liveAccounts,
      from: WALLET_ADDRESS,
    },
    mainnet: {
      type: "http",
      chainType: "l1",
      chainId: 1,
      url: resolveRpcUrl("MAINNET_RPC_URL", DEFAULT_MAINNET_RPC_URL),
      accounts: liveAccounts,
      from: WALLET_ADDRESS,
    },
  },
};

export default config;

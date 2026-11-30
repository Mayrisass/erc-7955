import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { getCacheDir } from "@nomicfoundation/hardhat-utils/global-dir";

function getHostCompilerPlatform() {
  switch (os.platform()) {
    case "win32":
      return "windows-amd64";
    case "darwin":
      return "macosx-amd64";
    case "linux":
      return os.arch() === "arm64" ? "linux-aarch64" : "linux-amd64";
    default:
      return "wasm";
  }
}

const COMPILERS = [
  {
    version: "0.7.6",
    longVersion: "0.7.6+commit.7338295f",
  },
  {
    version: "0.8.29",
    longVersion: "0.8.29+commit.ab55807c",
  },
];

function downloadBuffer(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          downloadBuffer(res.headers.location).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} fetching ${url}`));
          return;
        }
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => resolve(Buffer.concat(chunks)));
        res.on("error", reject);
      })
      .on("error", reject);
  });
}

/**
 * Extracts `package/soljson.js` from a gzipped npm tarball buffer without
 * relying on external `tar` binaries (works natively on Windows, macOS, Linux).
 */
function extractSoljsonFromTgz(tgzBuffer) {
  const tarBuffer = zlib.gunzipSync(tgzBuffer);
  let offset = 0;
  while (offset + 512 <= tarBuffer.length) {
    const header = tarBuffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) {
      break;
    }
    const name = header.subarray(0, 100).toString("utf8").replace(/\0.*$/u, "");
    const sizeOctal = header
      .subarray(124, 136)
      .toString("utf8")
      .replace(/\0.*$/u, "")
      .trim();
    const size = Number.parseInt(sizeOctal || "0", 8);
    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if (name === "package/soljson.js") {
      return tarBuffer.subarray(dataStart, dataEnd);
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  throw new Error("package/soljson.js not found in solc tarball");
}

async function main() {
  const globalCache = await getCacheDir();
  const cacheBase = path.join(globalCache, "compilers-v3");
  const wasmDir = path.join(cacheBase, "wasm");
  const hostPlatform = getHostCompilerPlatform();
  const nativeDir = path.join(cacheBase, hostPlatform);

  fs.mkdirSync(wasmDir, { recursive: true });
  fs.mkdirSync(nativeDir, { recursive: true });

  const wasmBuilds = [];
  const wasmReleases = {};
  const nativeBuilds = [];
  const nativeReleases = {};

  for (const { version, longVersion } of COMPILERS) {
    const wasmFileName = `soljson-v${longVersion}.js`;
    const wasmTarget = path.join(wasmDir, wasmFileName);

    if (!fs.existsSync(wasmTarget)) {
      const tgz = await downloadBuffer(
        `https://registry.npmjs.org/solc/-/solc-${version}.tgz`,
      );
      const soljson = extractSoljsonFromTgz(tgz);
      fs.writeFileSync(wasmTarget, soljson);
      console.log(`Installed solc WASM ${longVersion} -> ${wasmTarget}`);
    } else {
      console.log(`solc WASM ${longVersion} already cached`);
    }

    wasmBuilds.push({
      path: wasmFileName,
      version,
      longVersion,
      keccak256: `0x${"0".repeat(64)}`,
      sha256: `0x${"0".repeat(64)}`,
      urls: [],
    });
    wasmReleases[version] = wasmFileName;

    if (hostPlatform !== "wasm") {
      const ext = hostPlatform === "windows-amd64" ? ".exe" : "";
      const nativeFileName = `solc-${hostPlatform}-v${longVersion}${ext}`;
      const nativeBin = path.join(nativeDir, nativeFileName);
      const marker = `${nativeBin}.does.not.work`;
      if (!fs.existsSync(nativeBin)) {
        fs.writeFileSync(nativeBin, "", "utf8");
        fs.writeFileSync(marker, "", "utf8");
      }
      nativeBuilds.push({
        path: nativeFileName,
        version,
        longVersion,
        keccak256: `0x${"0".repeat(64)}`,
        sha256: `0x${"0".repeat(64)}`,
        urls: [],
      });
      nativeReleases[version] = nativeFileName;
    }
  }

  fs.writeFileSync(
    path.join(wasmDir, "list.json"),
    JSON.stringify(
      { builds: wasmBuilds, releases: wasmReleases, latestRelease: "0.8.29" },
      null,
      2,
    ),
    "utf8",
  );
  if (hostPlatform !== "wasm") {
    fs.writeFileSync(
      path.join(nativeDir, "list.json"),
      JSON.stringify(
        {
          builds: nativeBuilds,
          releases: nativeReleases,
          latestRelease: "0.8.29",
        },
        null,
        2,
      ),
      "utf8",
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { getAddress } from "viem";

const list = JSON.parse(
  readFileSync(new URL("../public/tokenlist.json", import.meta.url), "utf8"),
);

test("token list has a version, timestamp and unique chain/address pairs", () => {
  assert.equal(list.name, "ERC 7955 Token List");
  for (const part of ["major", "minor", "patch"]) {
    assert.ok(Number.isInteger(list.version[part]) && list.version[part] >= 0);
  }
  assert.ok(!Number.isNaN(Date.parse(list.timestamp)));
  assert.ok(list.tokens.length > 0);

  const keys = list.tokens.map(({ chainId, address }) => {
    assert.equal(address, getAddress(address));
    return `${chainId}:${address.toLowerCase()}`;
  });
  assert.equal(new Set(keys).size, keys.length);
});

test("JitoSOL entry identifies the Base ERC-20, not the Solana mint", () => {
  const token = list.tokens.find(({ symbol }) => symbol === "JitoSOL");
  assert.ok(token);
  assert.equal(token.chainId, 8453);
  assert.equal(token.address, "0x97bE14Dd8f994A5364573BC035D85309E7CB34de");
  assert.equal(token.name, "Jito Staked SOL");
  assert.equal(token.decimals, 9);
  assert.equal(token.extensions.coingeckoId, "jito-staked-sol");
  assert.equal(
    token.extensions.description,
    "MEV-Powered Liquid Staking Token",
  );
  assert.equal(token.extensions.twitter, "https://twitter.com/jito_sol");
  assert.equal(token.extensions.website, "https://www.jito.network/");
  assert.ok(token.logoURI.startsWith("https://"));
});

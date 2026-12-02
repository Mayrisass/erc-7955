import {
  Alert,
  Anchor,
  Avatar,
  Badge,
  Card,
  Code,
  Group,
  Loader,
  Stack,
  Text,
} from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { isAddress } from "viem";

type Token = {
  chainId: number;
  address: string;
  name: string;
  symbol: string;
  logoURI?: string;
  extensions?: {
    description?: string;
    website?: string;
  };
};

async function loadJitoSol(): Promise<Token> {
  const response = await fetch(`${import.meta.env.BASE_URL}tokenlist.json`);
  if (!response.ok) {
    throw new Error("Could not load the token list.");
  }

  const list: unknown = await response.json();
  if (!list || typeof list !== "object" || !("tokens" in list)) {
    throw new Error("The token list is invalid.");
  }

  const tokens = list.tokens;
  if (!Array.isArray(tokens)) {
    throw new Error("The token list is invalid.");
  }
  const token: unknown = tokens.find(
    (item: unknown) =>
      item !== null &&
      typeof item === "object" &&
      "symbol" in item &&
      item.symbol === "JitoSOL" &&
      "chainId" in item &&
      item.chainId === 8453,
  );

  if (
    !token ||
    typeof token !== "object" ||
    !("address" in token) ||
    typeof token.address !== "string" ||
    !isAddress(token.address) ||
    !("name" in token) ||
    typeof token.name !== "string" ||
    !("symbol" in token) ||
    token.symbol !== "JitoSOL"
  ) {
    throw new Error("JitoSOL on Base is not in the token list.");
  }
  return token as Token;
}

function JitoSol() {
  const {
    data: token,
    isPending,
    isError,
  } = useQuery({
    queryKey: ["tokenlist", "JitoSOL", 8453],
    queryFn: loadJitoSol,
    staleTime: Number.POSITIVE_INFINITY,
  });

  return (
    <Card withBorder radius="md" p="lg" aria-label="JitoSOL token information">
      <Stack gap="md">
        <Group justify="space-between" wrap="nowrap">
          <Group wrap="nowrap">
            <Avatar
              src={token?.logoURI}
              alt="JitoSOL logo"
              color="green"
              size="lg"
            >
              J
            </Avatar>
            <div>
              <Text fw={700} size="xl">
                {token?.name ?? "Jito Staked SOL"}
              </Text>
              <Text c="dimmed" size="sm">
                {token?.symbol ?? "JitoSOL"}
              </Text>
            </div>
          </Group>
          <Badge color="blue">Base</Badge>
        </Group>

        <Text>
          {token?.extensions?.description ?? "MEV-Powered Liquid Staking Token"}
        </Text>
        <Text size="sm" c="dimmed">
          This is an informational listing of the existing JitoSOL token on
          Base. It does not create a new token or require a wallet connection.
        </Text>

        {isPending && (
          <Group gap="xs">
            <Loader size="xs" />
            <Text size="sm">Loading token details…</Text>
          </Group>
        )}
        {isError && (
          <Alert color="red" title="Token details unavailable">
            The token list could not be loaded. Please try again later.
          </Alert>
        )}
        {token && (
          <Stack gap="xs">
            <Text size="sm">
              Base contract: <Code>{token.address}</Code>
            </Text>
            <Group gap="lg">
              <Anchor
                href={`https://basescan.org/token/${token.address}`}
                target="_blank"
                rel="noopener noreferrer"
                size="sm"
              >
                Verify on BaseScan
              </Anchor>
              {token.extensions?.website && (
                <Anchor
                  href={token.extensions.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  size="sm"
                >
                  Jito website
                </Anchor>
              )}
              <Anchor
                href={`${import.meta.env.BASE_URL}tokenlist.json`}
                size="sm"
              >
                Token list JSON
              </Anchor>
            </Group>
          </Stack>
        )}
      </Stack>
    </Card>
  );
}

export { JitoSol };

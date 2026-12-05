import crypto from 'node:crypto';
import { z } from 'zod';
import { decryptSecretPayload, encryptSecretPayload } from './cryptoVault.ts';
import { recordServerError } from './health.ts';

const EXTERNAL_REQUEST_TIMEOUT_MS = 15_000;
const nativeFetch = fetch;

async function fetchExternal(
  input: Parameters<typeof fetch>[0],
  init: Parameters<typeof fetch>[1] = {},
): ReturnType<typeof fetch> {
  return nativeFetch(input, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(EXTERNAL_REQUEST_TIMEOUT_MS),
  });
}

export const exchangeVerifySchema = z.object({
  provider: z.enum(['binance', 'bybit']),
  apiKey: z.string().min(8).max(200),
  apiSecret: z.string().min(8).max(200),
  testnet: z.boolean().optional(),
});

export const exchangeSyncSchema = z.object({
  provider: z.enum(['binance', 'bybit']),
  encryptedCredentials: z.string().min(10).max(4000),
  testnet: z.boolean().optional(),
});

async function fetchBinanceReadOnly(apiKey: string, apiSecret: string, testnet?: boolean) {
  const base = testnet ? 'https://testnet.binance.vision' : 'https://api.binance.com';
  const timestamp = Date.now();
  const query = `timestamp=${timestamp}&recvWindow=5000`;
  const signature = crypto.createHmac('sha256', apiSecret).update(query).digest('hex');

  // Verify API permissions first when on mainnet
  let permissions: Record<string, unknown> = { readOnlyChecked: false };
  if (!testnet) {
    const permRes = await fetchExternal(`${base}/sapi/v1/account/apiRestrictions?${query}&signature=${signature}`, {
      headers: { 'X-MBX-APIKEY': apiKey },
    });
    if (!permRes.ok) {
      throw new Error('Unable to verify Binance API restrictions. Sync is blocked until read-only permissions can be confirmed.');
    }
    {
      const permJson = (await permRes.json()) as Record<string, unknown>;
      permissions = permJson;
      const tradingOrTransferPermissions = [
        'enableWithdrawals',
        'enableInternalTransfer',
        'enableMargin',
        'enableSpotAndMarginTrading',
        'enableFutures',
        'enableVanillaOptions',
        'enablePortfolioMarginTrading',
      ];
      if (
        permJson.enableReading !== true ||
        tradingOrTransferPermissions.some((permission) => permJson[permission] !== false)
      ) {
        throw new Error('Security policy rejected key: Binance permissions could not be confirmed as strictly read-only.');
      }
    }
  }

  const ts2 = Date.now();
  const q2 = `timestamp=${ts2}&recvWindow=5000`;
  const sig2 = crypto.createHmac('sha256', apiSecret).update(q2).digest('hex');
  const acctRes = await fetchExternal(`${base}/api/v3/account?${q2}&signature=${sig2}`, {
    headers: { 'X-MBX-APIKEY': apiKey },
  });

  if (!acctRes.ok) {
    const errText = await acctRes.text();
    throw new Error(`Binance API verification failed (${acctRes.status}): ${errText.slice(0, 200)}`);
  }

  const acctJson = (await acctRes.json()) as {
    balances?: Array<{ asset: string; free: string; locked: string }>;
  };

  const nonZero = (acctJson.balances ?? [])
    .filter((b) => Number(b.free) > 0 || Number(b.locked) > 0)
    .slice(0, 40)
    .map((b) => ({
      symbol: b.asset,
      free: b.free,
      locked: b.locked,
      total: (Number(b.free) + Number(b.locked)).toString(),
    }));

  return { permissions, balances: nonZero };
}

async function fetchBybitReadOnly(apiKey: string, apiSecret: string, testnet?: boolean) {
  const base = testnet ? 'https://api-testnet.bybit.com' : 'https://api.bybit.com';
  const recvWindow = '5000';

  const signBybit = (ts: string, queryString: string) =>
    crypto.createHmac('sha256', apiSecret).update(`${ts}${apiKey}${recvWindow}${queryString}`).digest('hex');

  const ts1 = Date.now().toString();
  const sig1 = signBybit(ts1, '');
  const keyInfoRes = await fetchExternal(`${base}/v5/user/query-api`, {
    headers: {
      'X-BAPI-API-KEY': apiKey,
      'X-BAPI-SIGN': sig1,
      'X-BAPI-TIMESTAMP': ts1,
      'X-BAPI-RECV-WINDOW': recvWindow,
    },
  });

  if (!keyInfoRes.ok) {
    const errText = await keyInfoRes.text();
    throw new Error(`Bybit API verification failed (${keyInfoRes.status}): ${errText.slice(0, 200)}`);
  }

  const keyJson = (await keyInfoRes.json()) as {
    retCode?: number;
    retMsg?: string;
    result?: { readOnly?: number; permissions?: Record<string, string[]> };
  };
  if (keyJson.retCode !== 0) {
    throw new Error(`Bybit rejected API key: ${keyJson.retMsg || 'Unknown error'}`);
  }
  if (!keyJson.result || keyJson.result.readOnly !== 1) {
    throw new Error(
      'Security policy rejected key: Bybit API key is not read-only. Create a read-only key before connecting.',
    );
  }

  const ts2 = Date.now().toString();
  const q2 = 'accountType=UNIFIED';
  const sig2 = signBybit(ts2, q2);
  const balRes = await fetchExternal(`${base}/v5/account/wallet-balance?${q2}`, {
    headers: {
      'X-BAPI-API-KEY': apiKey,
      'X-BAPI-SIGN': sig2,
      'X-BAPI-TIMESTAMP': ts2,
      'X-BAPI-RECV-WINDOW': recvWindow,
    },
  });

  if (!balRes.ok) {
    const errText = await balRes.text();
    throw new Error(`Bybit wallet balance failed (${balRes.status}): ${errText.slice(0, 200)}`);
  }

  const balJson = (await balRes.json()) as {
    retCode?: number;
    retMsg?: string;
    result?: {
      list?: Array<{
        coin?: Array<{ coin: string; walletBalance: string; locked: string }>;
      }>;
    };
  };

  if (balJson.retCode !== 0) {
    throw new Error(`Bybit wallet query error: ${balJson.retMsg || 'Unknown error'}`);
  }

  const coins = balJson.result?.list?.[0]?.coin ?? [];
  const balances = coins
    .filter((c) => Number(c.walletBalance) > 0)
    .slice(0, 40)
    .map((c) => ({
      symbol: c.coin,
      free: c.walletBalance,
      locked: c.locked || '0',
      total: c.walletBalance,
    }));

  return { permissions: keyJson.result ?? {}, balances };
}

export async function verifyAndEncryptExchange(input: z.infer<typeof exchangeVerifySchema>, ownerUid: string) {
  try {
    // Fail fast when encryption is not configured; never make an exchange request first.
    const encryptedCredentials = encryptSecretPayload({
      apiKey: input.apiKey,
      apiSecret: input.apiSecret,
      testnet: input.testnet ? '1' : '0',
    }, ownerUid);

    const result =
      input.provider === 'binance'
        ? await fetchBinanceReadOnly(input.apiKey, input.apiSecret, input.testnet)
        : await fetchBybitReadOnly(input.apiKey, input.apiSecret, input.testnet);

    const maskedKey = `${input.apiKey.slice(0, 4)}...${input.apiKey.slice(-4)}`;
    return {
      verified: true,
      maskedKey,
      encryptedCredentials,
      balances: result.balances,
      permissions: result.permissions,
    };
  } catch (err) {
    recordServerError(`exchange.${input.provider}`, err);
    throw err;
  }
}

export async function syncEncryptedExchange(input: z.infer<typeof exchangeSyncSchema>, ownerUid: string) {
  try {
    const creds = decryptSecretPayload<{ apiKey: string; apiSecret: string; testnet?: string }>(
      input.encryptedCredentials,
      ownerUid,
    );
    const isTestnet = input.testnet ?? creds.testnet === '1';
    const result =
      input.provider === 'binance'
        ? await fetchBinanceReadOnly(creds.apiKey, creds.apiSecret, isTestnet)
        : await fetchBybitReadOnly(creds.apiKey, creds.apiSecret, isTestnet);
    return {
      verified: true,
      balances: result.balances,
    };
  } catch (err) {
    recordServerError(`exchange.sync.${input.provider}`, err);
    throw err;
  }
}

const CHAIN_CONFIGS: Record<
  number,
  {
    name: string;
    symbol: string;
    rpcUrl: string;
    coingeckoId: string;
    tokens: Array<{ symbol: string; address: string; decimals: number; usdPeg?: boolean }>;
  }
> = {
  1: {
    name: 'Ethereum Mainnet',
    symbol: 'ETH',
    rpcUrl: 'https://ethereum-rpc.publicnode.com',
    coingeckoId: 'ethereum',
    tokens: [
      { symbol: 'USDC', address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6, usdPeg: true },
      { symbol: 'USDT', address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', decimals: 6, usdPeg: true },
    ],
  },
  8453: {
    name: 'Base',
    symbol: 'ETH',
    rpcUrl: 'https://mainnet.base.org',
    coingeckoId: 'ethereum',
    tokens: [
      { symbol: 'USDC', address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6, usdPeg: true },
    ],
  },
  137: {
    name: 'Polygon',
    symbol: 'POL',
    rpcUrl: 'https://polygon-bor-rpc.publicnode.com',
    coingeckoId: 'matic-network',
    tokens: [
      { symbol: 'USDC', address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', decimals: 6, usdPeg: true },
      { symbol: 'USDT', address: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', decimals: 6, usdPeg: true },
    ],
  },
  56: {
    name: 'BNB Smart Chain',
    symbol: 'BNB',
    rpcUrl: 'https://bsc-rpc.publicnode.com',
    coingeckoId: 'binancecoin',
    tokens: [
      { symbol: 'USDT', address: '0x55d398326f99059fF775485246999027B3197955', decimals: 18, usdPeg: true },
      { symbol: 'USDC', address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', decimals: 18, usdPeg: true },
    ],
  },
};

async function rpcCall(rpcUrl: string, method: string, params: unknown[]): Promise<string> {
  const res = await fetchExternal(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const data = (await res.json()) as { result?: string; error?: { message?: string } };
  if (data.error) throw new Error(data.error.message || 'RPC error');
  return data.result ?? '0x0';
}

function formatUnitsHex(hexValue: string, decimals: number): string {
  const big = BigInt(hexValue || '0x0');
  const divisor = 10n ** BigInt(decimals);
  const whole = big / divisor;
  const frac = (big % divisor).toString().padStart(decimals, '0').slice(0, 6);
  return `${whole.toString()}.${frac}`.replace(/\.?0+$/, '') || '0';
}

export async function queryEvmWalletBalances(address: string, chainIds: number[]) {
  if (!/^0x[a-fA-F0-9]{40}$/.test(address)) {
    throw new Error('Invalid EVM wallet address.');
  }

  const uniqueChains = chainIds.filter((c) => c in CHAIN_CONFIGS);
  if (uniqueChains.length === 0) {
    throw new Error('Unsupported chain IDs.');
  }

  let prices: Record<string, { usd?: number }> = {};
  try {
    const cgIds = Array.from(new Set(uniqueChains.map((c) => CHAIN_CONFIGS[c].coingeckoId))).join(',');
    const priceRes = await fetchExternal(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(cgIds)}&vs_currencies=usd`,
    );
    if (priceRes.ok) {
      prices = (await priceRes.json()) as Record<string, { usd?: number }>;
    }
  } catch {
    // Market pricing optional; balances still accurately returned without USD price
  }

  const results: Array<{
    chainId: number;
    chainName: string;
    symbol: string;
    balance: string;
    usdValue: string | null;
    kind: 'native' | 'token';
  }> = [];

  const paddedAddr = address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const balanceOfData = `0x70a08231${paddedAddr}`;

  for (const chainId of uniqueChains) {
    const cfg = CHAIN_CONFIGS[chainId];
    const nativeHex = await rpcCall(cfg.rpcUrl, 'eth_getBalance', [address, 'latest']);
    const nativeBal = formatUnitsHex(nativeHex, 18);
    const spot = prices[cfg.coingeckoId]?.usd;
    results.push({
      chainId,
      chainName: cfg.name,
      symbol: cfg.symbol,
      balance: nativeBal,
      usdValue: typeof spot === 'number' ? (Number(nativeBal) * spot).toFixed(2) : null,
      kind: 'native',
    });

    for (const tok of cfg.tokens) {
      try {
        const tokHex = await rpcCall(cfg.rpcUrl, 'eth_call', [{ to: tok.address, data: balanceOfData }, 'latest']);
        const tokBal = formatUnitsHex(tokHex, tok.decimals);
        results.push({
          chainId,
          chainName: cfg.name,
          symbol: tok.symbol,
          balance: tokBal,
          usdValue: tok.usdPeg ? Number(tokBal).toFixed(2) : null,
          kind: 'token',
        });
      } catch {
        // Ignore individual token RPC call failure
      }
    }
  }

  return results;
}

export function getLocalProviderCapabilities() {
  const waafiConfigured = Boolean(
    process.env.WAAFIPAY_MERCHANT_UID &&
      process.env.WAAFIPAY_API_USER_ID &&
      process.env.WAAFIPAY_API_KEY,
  );
  return {
    waafipay: {
      configured: waafiConfigured,
      status: waafiConfigured ? 'credentials_present' : 'requires_merchant_credentials',
      requirements:
        'Requires official WaafiPay Merchant API credentials (WAAFIPAY_MERCHANT_UID, WAAFIPAY_API_USER_ID, WAAFIPAY_API_KEY) and WaafiPay merchant onboarding approval.',
      alternative: 'Verified CSV/JSON statement import & manual ledger reconciliation.',
    },
    salaam_bank: {
      configured: false,
      status: 'requires_partner_api_approval',
      requirements:
        'Salaam Bank does not provide a public self-serve retail Open Banking API. Requires direct institutional partner agreement and API credentials.',
      alternative: 'Verified CSV/JSON statement import & manual ledger reconciliation.',
    },
  };
}

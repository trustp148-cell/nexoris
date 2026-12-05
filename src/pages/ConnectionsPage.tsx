import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Link2, QrCode, RefreshCw, ShieldAlert, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { newRecordId, useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { apiFetch } from '../lib/api';
import { db } from '../lib/firebase';
import { applyTransactionDeltaToBalance, computeBaseAmount } from '../engines/finance';
import type { ConnectedAccountItem, FinancialAccountItem } from '../types/nexoris';

interface LocalCapability {
  waafipay: { configured: boolean; status: string; requirements: string; alternative: string };
  salaam_bank: { configured: boolean; status: string; requirements: string; alternative: string };
}

export const ConnectionsPage: React.FC = () => {
  const { user, baseCurrency } = useAuth();
  const {
    items: connections,
    createItem: createConnection,
    updateItem: updateConnection,
    removeItem: removeConnection,
  } = useUserCollection<ConnectedAccountItem>('connectedAccounts', 50);
  const { items: syncLogs, createItem: createSyncLog } = useUserCollection<{
    id: string;
    userId: string;
    connectedAccountId: string;
    status: 'success' | 'failed';
    summary: string;
  }>('syncLogs', 100);
  const { items: finAccounts } = useUserCollection<FinancialAccountItem>('financialAccounts', 100);

  const [localCaps, setLocalCaps] = useState<LocalCapability | null>(null);
  const [exchangeModal, setExchangeModal] = useState<'binance' | 'bybit' | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrAddress, setQrAddress] = useState<string | null>(null);
  const [importModalProvider, setImportModalProvider] = useState<'waafipay' | 'salaam_bank' | null>(null);

  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [testnet, setTestnet] = useState(false);
  const [walletAddress, setWalletAddress] = useState('');
  const [walletLabel, setWalletLabel] = useState('Primary EVM Wallet');
  const [walletProvider, setWalletProvider] = useState<'metamask' | 'trust_wallet'>('metamask');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Statement import state
  const [importFinAccountId, setImportFinAccountId] = useState('');
  const [csvText, setCsvText] = useState('date,title,type,amount,category\n');
  const [importFxRate, setImportFxRate] = useState('');

  useEffect(() => {
    if (!user?.emailVerified) return;
    apiFetch<LocalCapability>('/api/integrations/local-providers')
      .then(setLocalCaps)
      .catch(() => {});
  }, [user]);

  const connectBrowserEvm = async () => {
    setErrorMsg(null);
    const eth = (window as unknown as { ethereum?: { request: (arg: { method: string }) => Promise<string[]> } }).ethereum;
    if (!eth) {
      setErrorMsg('No injected EVM wallet detected in this browser. You can paste any public 0x address below for read-only balance verification.');
      return;
    }
    try {
      const accounts = await eth.request({ method: 'eth_requestAccounts' });
      if (accounts[0]) {
        setWalletAddress(accounts[0]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Wallet authorization cancelled.');
    }
  };

  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        address: string;
        balances: Array<{ chainName: string; symbol: string; balance: string; usdValue: string | null }>;
      }>('/api/integrations/wallet/balances', {
        method: 'POST',
        body: JSON.stringify({ address: walletAddress.trim(), chainIds: [1, 8453, 137, 56] }),
      });

      const id = await createConnection({
        provider: walletProvider,
        connectionKind: 'evm_wallet',
        displayLabel: walletLabel.trim() || `${walletProvider} (${res.address.slice(0, 6)}...)`,
        externalIdentifier: res.address,
        status: 'connected',
        balancesSnapshot: res.balances.map((b) => ({
          symbol: b.symbol,
          balance: b.balance,
          usdValue: b.usdValue,
          chainName: b.chainName,
        })),
        lastSyncedAt: new Date().toISOString(),
      });
      await createSyncLog({
        connectedAccountId: id,
        status: 'success',
        summary: `Verified EVM wallet ${res.address} across 4 chains`,
      });
      setStatusMsg('Non-custodial EVM wallet verified and synced.');
      setWalletAddress('');
      setWalletModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Wallet verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exchangeModal) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        verified: boolean;
        maskedKey: string;
        encryptedCredentials: string;
        balances: Array<{ symbol: string; total: string }>;
      }>('/api/integrations/exchange/verify', {
        method: 'POST',
        body: JSON.stringify({
          provider: exchangeModal,
          apiKey: apiKey.trim(),
          apiSecret: apiSecret.trim(),
          testnet,
        }),
      });

      const id = await createConnection({
        provider: exchangeModal,
        connectionKind: 'exchange_readonly',
        displayLabel: `${exchangeModal.toUpperCase()} (${res.maskedKey})`,
        externalIdentifier: res.maskedKey,
        encryptedCredentials: res.encryptedCredentials,
        status: 'connected',
        balancesSnapshot: res.balances.map((b) => ({
          symbol: b.symbol,
          balance: b.total,
        })),
        lastSyncedAt: new Date().toISOString(),
      });
      await createSyncLog({
        connectedAccountId: id,
        status: 'success',
        summary: `Verified read-only ${exchangeModal} API key (${res.balances.length} non-zero assets)`,
      });
      setApiKey('');
      setApiSecret('');
      setExchangeModal(null);
      setStatusMsg(`${exchangeModal.toUpperCase()} read-only key verified and encrypted.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Exchange verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const syncConnection = async (conn: ConnectedAccountItem) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      if (conn.connectionKind === 'evm_wallet' && conn.externalIdentifier) {
        const res = await apiFetch<{
          balances: Array<{ chainName: string; symbol: string; balance: string; usdValue: string | null }>;
        }>('/api/integrations/wallet/balances', {
          method: 'POST',
          body: JSON.stringify({ address: conn.externalIdentifier, chainIds: [1, 8453, 137, 56] }),
        });
        await updateConnection(conn.id, {
          status: 'connected',
          balancesSnapshot: res.balances,
          lastSyncedAt: new Date().toISOString(),
        });
        await createSyncLog({
          connectedAccountId: conn.id,
          status: 'success',
          summary: `Synced ${res.balances.length} on-chain balances`,
        });
      } else if (conn.connectionKind === 'exchange_readonly' && conn.encryptedCredentials) {
        const res = await apiFetch<{
          balances: Array<{ symbol: string; total: string }>;
        }>('/api/integrations/exchange/sync', {
          method: 'POST',
          body: JSON.stringify({
            provider: conn.provider,
            encryptedCredentials: conn.encryptedCredentials,
          }),
        });
        await updateConnection(conn.id, {
          status: 'connected',
          balancesSnapshot: res.balances.map((b) => ({ symbol: b.symbol, balance: b.total })),
          lastSyncedAt: new Date().toISOString(),
        });
        await createSyncLog({
          connectedAccountId: conn.id,
          status: 'success',
          summary: `Synced ${res.balances.length} exchange balances`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      await updateConnection(conn.id, { status: 'verification_failed', lastError: msg });
      await createSyncLog({ connectedAccountId: conn.id, status: 'failed', summary: msg });
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const openQrModal = async (address: string) => {
    const url = await QRCode.toDataURL(address, { width: 220, margin: 2 });
    setQrAddress(address);
    setQrDataUrl(url);
  };

  const handleImportStatement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !importModalProvider) return;
    const targetAcc = finAccounts.find((a) => a.id === (importFinAccountId || finAccounts[0]?.id));
    if (!targetAcc) {
      setErrorMsg('Please create a Finance Account first before importing statement entries.');
      return;
    }

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const dataLines = lines[0]?.toLowerCase().startsWith('date,') ? lines.slice(1) : lines;

    const fxRate = targetAcc.currency === baseCurrency && !importFxRate.trim() ? '1' : importFxRate.trim();
    if (!Number.isFinite(Number(fxRate)) || Number(fxRate) <= 0) {
      setErrorMsg(`Enter a valid ${targetAcc.currency} to ${baseCurrency} exchange rate greater than zero.`);
      return;
    }
    if (dataLines.length > 450) {
      setErrorMsg('Import is limited to 450 rows at a time. Split the statement into smaller batches.');
      return;
    }

    const batch = writeBatch(db);
    let runningBal = targetAcc.currentBalance;
    let importedCount = 0;

    for (const line of dataLines) {
      const [dateStr, titleStr, typeStr, amtStr, catStr] = line.split(',').map((s) => s.trim());
      const amountValue = Number(amtStr);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') || !titleStr || !Number.isFinite(amountValue) || amountValue <= 0) continue;
      const txType = typeStr?.toLowerCase() === 'expense' ? 'expense' : 'income';
      const amtFixed = amountValue.toFixed(2);
      const txId = newRecordId();
      batch.set(doc(db, 'users', user.uid, 'transactions', txId), {
        userId: user.uid,
        accountId: targetAcc.id,
        txType,
        title: `[${importModalProvider.toUpperCase()}] ${titleStr}`,
        category: catStr || 'Statement Import',
        amount: amtFixed,
        currency: targetAcc.currency,
        exchangeRateToBase: fxRate,
        baseAmount: computeBaseAmount(amtFixed, fxRate),
        txDate: dateStr,
        isInternalTransfer: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      runningBal = applyTransactionDeltaToBalance(runningBal, txType, amtFixed);
      importedCount += 1;
    }

    if (importedCount === 0) {
      setErrorMsg('No valid CSV rows found (expected: date,title,type,amount,category).');
      return;
    }

    batch.update(doc(db, 'users', user.uid, 'financialAccounts', targetAcc.id), {
      currentBalance: runningBal,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const connId = await createConnection({
      provider: importModalProvider,
      connectionKind: 'manual_import',
      displayLabel: `${importModalProvider === 'waafipay' ? 'WaafiPay' : 'Salaam Bank'} Statement Ledger`,
      status: 'connected',
      lastSyncedAt: new Date().toISOString(),
    });
    await createSyncLog({
      connectedAccountId: connId,
      status: 'success',
      summary: `Imported ${importedCount} verified rows into ${targetAcc.name}`,
    });
    setStatusMsg(`Imported ${importedCount} statement transactions into ${targetAcc.name}.`);
    setImportModalProvider(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold">External Financial Connections</h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Non-custodial crypto wallets, read-only exchange API sync, and honest local provider adapters.
        </p>
      </div>

      {statusMsg && (
        <div className="text-xs rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 px-4 py-2.5">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="text-xs rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-4 py-2.5">
          {errorMsg}
        </div>
      )}

      {/* Provider Catalog */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="text-xs text-indigo-600 font-semibold uppercase">Non-Custodial EVM</div>
          <h2 className="text-base font-semibold">MetaMask / Trust Wallet</h2>
          <p className="text-xs text-slate-500">
            Connect via browser wallet or public address across Ethereum, Base, Polygon, and BNB Smart Chain. Receive-only QR supported; private keys never touch NEXORIS.
          </p>
          <button
            type="button"
            onClick={() => setWalletModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            <Link2 className="w-3.5 h-3.5" />
            Connect Wallet
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="text-xs text-emerald-600 font-semibold uppercase">Read-Only Exchange API</div>
          <h2 className="text-base font-semibold">Binance & Bybit</h2>
          <p className="text-xs text-slate-500">
            Server-side HMAC verification rejects keys with withdrawal or trading rights and encrypts read-only secrets with AES-256-GCM.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setExchangeModal('binance')}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Connect Binance
            </button>
            <button
              type="button"
              onClick={() => setExchangeModal('bybit')}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Connect Bybit
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="text-xs text-amber-600 font-semibold uppercase flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Merchant / Partner API Gate</span>
          </div>
          <h2 className="text-base font-semibold">WaafiPay & Salaam Bank</h2>
          <p className="text-xs text-slate-500">
            {localCaps?.waafipay.configured
              ? 'WaafiPay merchant credentials detected on server.'
              : 'Live auto-sync requires official WaafiPay merchant keys and Salaam Bank institutional partner API approval. Use Statement Import below for verified ledger tracking.'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setImportModalProvider('waafipay')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <Upload className="w-3.5 h-3.5" />
              WaafiPay CSV
            </button>
            <button
              type="button"
              onClick={() => setImportModalProvider('salaam_bank')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <Upload className="w-3.5 h-3.5" />
              Salaam CSV
            </button>
          </div>
        </div>
      </div>

      {/* Active Connections */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-base font-semibold">Verified Connections ({connections.length})</h2>
        {connections.length === 0 ? (
          <p className="text-sm text-slate-500">No external wallets or exchanges connected yet.</p>
        ) : (
          <div className="space-y-3">
            {connections.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">{c.displayLabel}</div>
                    <div className="text-xs text-slate-500">
                      {c.provider} · Status: {c.status.replace(/_/g, ' ')} ·{' '}
                      {c.lastSyncedAt ? `Synced ${c.lastSyncedAt.slice(0, 16)}` : 'Never synced'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.connectionKind === 'evm_wallet' && c.externalIdentifier && (
                      <button
                        type="button"
                        onClick={() => void openQrModal(c.externalIdentifier!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Receive QR
                      </button>
                    )}
                    {c.connectionKind !== 'manual_import' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void syncConnection(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Sync
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void removeConnection(c.id)}
                      className="px-2.5 py-1 text-xs text-rose-600 rounded-lg border border-rose-200 dark:border-rose-900"
                    >
                      Disconnect
                    </button>
                  </div>
                </div>

                {c.balancesSnapshot && c.balancesSnapshot.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {c.balancesSnapshot
                      .filter((b) => Number(b.balance) > 0 || b.symbol === 'ETH' || b.symbol === 'BNB' || b.symbol === 'POL')
                      .slice(0, 8)
                      .map((b, i) => (
                        <div key={i} className="text-xs p-2 rounded bg-slate-50 dark:bg-slate-800/60">
                          <div className="font-semibold">
                            {b.symbol} {b.chainName ? `(${b.chainName})` : ''}
                          </div>
                          <div className="font-mono tabular-nums">
                            {b.balance}
                            {b.usdValue ? ` ($${b.usdValue})` : ''}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sync Logs */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-base font-semibold">Sync Audit Logs</h2>
        {syncLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No sync events recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {syncLogs.slice(0, 15).map((s) => (
              <div key={s.id} className="py-2 flex justify-between gap-2">
                <span>{s.summary}</span>
                <span className={s.status === 'success' ? 'text-emerald-600' : 'text-rose-600'}>
                  {s.status.toUpperCase()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Connect EVM Wallet Modal */}
      <Modal open={walletModalOpen} onClose={() => setWalletModalOpen(false)} title="Connect EVM Wallet (Read-Only)" maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleSaveWallet(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Wallet App</label>
              <select
                value={walletProvider}
                onChange={(e) => setWalletProvider(e.target.value as 'metamask' | 'trust_wallet')}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="metamask">MetaMask</option>
                <option value="trust_wallet">Trust Wallet</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Label</label>
              <input
                value={walletLabel}
                onChange={(e) => setWalletLabel(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => void connectBrowserEvm()}
            className="w-full py-2 text-xs font-semibold rounded-lg border border-indigo-300 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400"
          >
            Detect Address from Browser Extension
          </button>

          <div>
            <label className="block text-xs font-medium mb-1">Public 0x Address</label>
            <input
              required
              pattern="^0x[a-fA-F0-9]{40}$"
              value={walletAddress}
              onChange={(e) => setWalletAddress(e.target.value)}
              placeholder="0x..."
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setWalletModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white disabled:opacity-50">
              {busy ? 'Querying On-Chain...' : 'Verify & Sync'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Connect Exchange Modal */}
      <Modal
        open={Boolean(exchangeModal)}
        onClose={() => setExchangeModal(null)}
        title={`Connect ${exchangeModal?.toUpperCase() || ''} (Read-Only Key)`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleVerifyExchange(e)} className="space-y-3">
          <p className="text-xs text-slate-500">
            Keys with withdrawal or trading permissions are automatically rejected by NEXORIS security policy.
          </p>
          <div>
            <label className="block text-xs font-medium mb-1">Read-Only API Key</label>
            <input
              required
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">API Secret</label>
            <input
              type="password"
              required
              value={apiSecret}
              onChange={(e) => setApiSecret(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={testnet} onChange={(e) => setTestnet(e.target.checked)} />
            Use Exchange Testnet
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExchangeModal(null)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white disabled:opacity-50">
              {busy ? 'Verifying...' : 'Verify & Encrypt'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Receive QR Modal */}
      <Modal open={Boolean(qrDataUrl)} onClose={() => setQrDataUrl(null)} title="Wallet Receive QR" maxWidthClass="max-w-sm">
        {qrDataUrl && (
          <div className="text-center space-y-3">
            <img src={qrDataUrl} alt="Wallet QR" className="mx-auto rounded-lg border p-2 bg-white" />
            <div className="text-xs font-mono break-all text-slate-600 dark:text-slate-300">{qrAddress}</div>
          </div>
        )}
      </Modal>

      {/* Statement CSV Import Modal */}
      <Modal
        open={Boolean(importModalProvider)}
        onClose={() => setImportModalProvider(null)}
        title={`Import ${importModalProvider === 'waafipay' ? 'WaafiPay' : 'Salaam Bank'} Statement CSV`}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleImportStatement(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Target Finance Account</label>
            <select
              value={importFinAccountId || finAccounts[0]?.id || ''}
              onChange={(e) => setImportFinAccountId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              {finAccounts.map((fa) => (
                <option key={fa.id} value={fa.id}>
                  {fa.name} ({fa.currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              {finAccounts.find((account) => account.id === (importFinAccountId || finAccounts[0]?.id))?.currency || 'Account'} to {baseCurrency} conversion rate (1 if same currency)
            </label>
            <input
              type="number"
              min="0.00000001"
              step="any"
              value={importFxRate}
              onChange={(e) => setImportFxRate(e.target.value)}
              placeholder={finAccounts.find((account) => account.id === (importFinAccountId || finAccounts[0]?.id))?.currency === baseCurrency ? '1' : 'Enter verified rate'}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">CSV Rows (date,title,type,amount,category)</label>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setImportModalProvider(null)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Import to Ledger
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

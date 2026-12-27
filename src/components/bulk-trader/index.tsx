// @ts-nocheck
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { runInAction } from 'mobx';
import { api_base } from '@/external/bot-skeleton';
import { LogTypes } from '@/external/bot-skeleton/constants/messages';
import { useStore } from '@/hooks/useStore';
import { isDemoAccount } from '@/utils/account-helpers';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';

const MARKETS = [
    { symbol: '1HZ10V', name: 'Volatility 10 (1s) Index' },
    { symbol: '1HZ15V', name: 'Volatility 15 (1s) Index' },
    { symbol: '1HZ25V', name: 'Volatility 25 (1s) Index' },
    { symbol: '1HZ50V', name: 'Volatility 50 (1s) Index' },
    { symbol: '1HZ75V', name: 'Volatility 75 (1s) Index' },
    { symbol: '1HZ100V', name: 'Volatility 100 (1s) Index' },
    { symbol: 'R_10', name: 'Volatility 10 Index' },
    { symbol: 'R_25', name: 'Volatility 25 Index' },
    { symbol: 'R_50', name: 'Volatility 50 Index' },
    { symbol: 'R_75', name: 'Volatility 75 Index' },
    { symbol: 'R_100', name: 'Volatility 100 Index' },
];
const TRADE_TYPES = ['Even/Odd', 'Over/Under', 'Matches/Differs'];
const MAX_TRADES = 20;

type TradeRow = { id: string; side: string; stake: number; status: 'open' | 'won' | 'lost' | 'error'; profit?: number; note?: string };

// Deriv contract types for each button of each trade type
const SIDES: Record<string, { a: [string, string, string]; b: [string, string, string]; needsDigit: boolean }> = {
    'Even/Odd': { a: ['Even', 'DIGITEVEN', '#0d9488'], b: ['Odd', 'DIGITODD', '#ef4444'], needsDigit: false },
    'Over/Under': { a: ['Over', 'DIGITOVER', '#0d9488'], b: ['Under', 'DIGITUNDER', '#ef4444'], needsDigit: true },
    'Matches/Differs': { a: ['Matches', 'DIGITMATCH', '#0d9488'], b: ['Differs', 'DIGITDIFF', '#ef4444'], needsDigit: true },
};

const lastDigit = (quote: number, pip: number) => Number(quote.toFixed(pip).slice(-1));

// Feeds one contract into Summary, Transactions and Journal, even if this tab is closed
const trackContract = (contractId: number, stores: any) => {
    const { transactions, summary_card, journal } = stores;
    let bought = false;
    const sub = api_base.api.onMessage().subscribe(({ data }: any) => {
        const c = data?.proposal_open_contract;
        if (data?.msg_type !== 'proposal_open_contract' || c?.contract_id !== contractId) return;
        const contract = { ...c, id: String(c.contract_id) };
        transactions.onBotContractEvent(contract);
        summary_card.onBotContractEvent(contract);
        if (!bought) {
            bought = true;
            journal.onLogSuccess({
                log_type: LogTypes.PURCHASE,
                extra: { longcode: c.longcode, transaction_id: c.transaction_ids?.buy },
            });
        }
        if (c.is_sold) {
            journal.onLogSuccess({
                log_type: Number(c.profit) > 0 ? LogTypes.PROFIT : LogTypes.LOST,
                extra: { currency: c.currency, profit: c.profit },
            });
            sub.unsubscribe();
        }
    });
};

const BulkTrader = () => {
    const stores = useStore();
    const [symbol, setSymbol] = useState('R_100');
    const [tradeType, setTradeType] = useState('Even/Odd');
    const [count, setCount] = useState(1000);
    const [barrier, setBarrier] = useState(5);
    const [digits, setDigits] = useState<number[]>([]);
    const [lastQuote, setLastQuote] = useState<string>('');
    const [status, setStatus] = useState<'connecting' | 'live' | 'error'>('connecting');
    const [duration, setDuration] = useState(1);
    const [stake, setStake] = useState(0.5);
    const [numTrades, setNumTrades] = useState(1);
    const [busy, setBusy] = useState(false);
    const [trades, setTrades] = useState<TradeRow[]>([]);
    const [message, setMessage] = useState('');
    const [attempt, setAttempt] = useState(0);
    const subId = useRef<string | null>(null);
    const pip = useRef(2);

    const limit = Math.min(Math.max(Number(count) || 1000, 50), 5000);

    useEffect(() => {
        let alive = true;
        setStatus('connecting');
        setDigits([]);
        const ws = new WebSocket(WS_URL);
        ws.onopen = () =>
            ws.send(
                JSON.stringify({ ticks_history: symbol, end: 'latest', count: limit, style: 'ticks', subscribe: 1 })
            );
        ws.onmessage = e => {
            if (!alive) return;
            try {
                const d = JSON.parse(e.data);
                if (d.error) return setStatus('error');
                if (d.subscription?.id) subId.current = d.subscription.id;
                if (typeof d.pip_size === 'number') pip.current = d.pip_size;
                if (d.msg_type === 'history' && d.history?.prices) {
                    const ds = d.history.prices.map((p: any) => lastDigit(Number(p), pip.current));
                    setDigits(ds);
                    setLastQuote(Number(d.history.prices.at(-1)).toFixed(pip.current));
                    setStatus('live');
                }
                if (d.msg_type === 'tick' && d.tick) {
                    if (typeof d.tick.pip_size === 'number') pip.current = d.tick.pip_size;
                    const q = Number(d.tick.quote);
                    setLastQuote(q.toFixed(pip.current));
                    setDigits(prev => [...prev, lastDigit(q, pip.current)].slice(-limit));
                    setStatus('live');
                }
            } catch {
                /* ignore malformed frames */
            }
        };
        ws.onerror = () => alive && setStatus('error');
        ws.onclose = () => alive && setStatus(s => (s === 'live' ? 'error' : s));
        return () => {
            alive = false;
            try {
                if (ws.readyState === WebSocket.OPEN && subId.current) ws.send(JSON.stringify({ forget: subId.current }));
                ws.close();
            } catch {
                /* noop */
            }
        };
    }, [symbol, limit, attempt]);

    // Track the result of each purchased contract
    useEffect(() => {
        if (!api_base?.api?.onMessage) return;
        const sub = api_base.api.onMessage().subscribe(({ data }: any) => {
            if (data?.msg_type !== 'proposal_open_contract') return;
            const c = data.proposal_open_contract;
            if (!c?.contract_id || !c.is_sold) return;
            const id = String(c.contract_id);
            setTrades(prev =>
                prev.map(t =>
                    t.id === id
                        ? { ...t, status: Number(c.profit) >= 0 ? 'won' : 'lost', profit: Number(c.profit) }
                        : t
                )
            );
        });
        return () => sub?.unsubscribe?.();
    }, []);

    const placeTrades = async (contractType: string, label: string, needsDigit: boolean) => {
        setMessage('');
        if (!api_base?.api || !api_base.is_authorized) {
            return setMessage('Please log in first (top right) to place trades.');
        }
        const n = Math.min(Math.max(Math.floor(numTrades) || 1, 1), MAX_TRADES);
        const amount = Number(stake);
        const dur = Math.min(Math.max(Math.floor(duration) || 1, 1), 10);
        if (!(amount > 0)) return setMessage('Enter a stake greater than 0.');
        const loginid = api_base.account_info?.loginid || '';
        const currency = api_base.account_info?.currency || 'USD';
        {
            const account = isDemoAccount(loginid) ? 'DEMO' : 'REAL';
            const ok = window.confirm(
                `${account} ACCOUNT (${loginid})\n\nPlace ${n} x ${label} trade(s) at ${amount} ${currency} each?\nTotal stake: ${(n * amount).toFixed(2)} ${currency}`
            );
            if (!ok) return;
        }
        setBusy(true);
        // one batch counts as one run in the Summary
        if (!stores.run_panel.is_running) {
            runInAction(() => {
                stores.run_panel.run_id = `bulk-${Date.now()}`;
                stores.run_panel.is_drawer_open = true;
            });
        }
        const request: any = {
            buy: '1',
            price: amount,
            parameters: {
                amount,
                basis: 'stake',
                contract_type: contractType,
                currency,
                duration: dur,
                duration_unit: 't',
                underlying_symbol: symbol,
            },
        };
        if (needsDigit) request.parameters.barrier = String(barrier);

        const results = await Promise.allSettled(
            Array.from({ length: n }, () => api_base.api.send(JSON.parse(JSON.stringify(request))))
        );
        const rows: TradeRow[] = [];
        results.forEach((r: any) => {
            const resp = r.status === 'fulfilled' ? r.value : r.reason;
            const err = resp?.error || (r.status === 'rejected' ? resp : null);
            if (resp?.buy?.contract_id) {
                const id = String(resp.buy.contract_id);
                rows.push({ id, side: label, stake: amount, status: 'open' });
                trackContract(resp.buy.contract_id, stores);
                api_base.api.send({ proposal_open_contract: 1, contract_id: resp.buy.contract_id, subscribe: 1 }).catch?.(() => {});
            } else {
                rows.push({ id: `e${Date.now()}${Math.random()}`, side: label, stake: amount, status: 'error', note: err?.message || 'Trade failed' });
            }
        });
        setTrades(prev => [...rows, ...prev].slice(0, 50));
        const failed = rows.filter(r => r.status === 'error').length;
        if (failed) setMessage(`${failed} of ${n} trades failed: ${rows.find(r => r.status === 'error')?.note}`);
        setBusy(false);
    };

    const stats = useMemo(() => {
        const total = digits.length || 1;
        const counts = Array(10).fill(0);
        digits.forEach(d => counts[d]++);
        const pct = counts.map(c => (c / total) * 100);
        const even = digits.filter(d => d % 2 === 0).length;
        const over = digits.filter(d => d > barrier).length;
        const under = digits.filter(d => d < barrier).length;
        const order = [...Array(10).keys()].sort((x, y) => pct[x] - pct[y]); // least -> most
        return { pct, even, odd: digits.length - even, over, under, equal: digits.length - over - under, least: order[0], second: order[1], most: order[9], total: digits.length };
    }, [digits, barrier]);

    const cur = digits.length ? digits[digits.length - 1] : null;
    const row = (label: string, a: number, b: number) => (
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', margin: '8px 0' }}>
            <div style={card}>
                {label.split('/')[0]}: <b>{a}</b> ({((a / (stats.total || 1)) * 100).toFixed(1)}%)
            </div>
            <div style={card}>
                {label.split('/')[1]}: <b>{b}</b> ({((b / (stats.total || 1)) * 100).toFixed(1)}%)
            </div>
        </div>
    );

    const statusText = status === 'live' ? 'Live ticks connected' : status === 'error' ? 'Connection lost' : 'Connecting to Deriv live ticks...';

    return (
        <div>
        <div style={{ padding: 16, background: 'var(--general-main-1)', borderRadius: 16, color: 'var(--text-general)', maxWidth: 1100, margin: '12px auto' }}>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <label style={{ flex: 1, minWidth: 220 }}>
                    <div style={lbl}>MARKET</div>
                    <select style={inp} value={symbol} onChange={e => setSymbol(e.target.value)}>
                        {MARKETS.map(m => (
                            <option key={m.symbol} value={m.symbol}>{m.name}</option>
                        ))}
                    </select>
                </label>
                <label style={{ flex: 1, minWidth: 220 }}>
                    <div style={lbl}>TRADE TYPE</div>
                    <select style={inp} value={tradeType} onChange={e => setTradeType(e.target.value)}>
                        {TRADE_TYPES.map(t => (
                            <option key={t}>{t}</option>
                        ))}
                    </select>
                </label>
            </div>
            <label style={{ display: 'block', marginTop: 12, textAlign: 'center' }}>
                <div style={lbl}>NUMBER OF TICKS (50–5000)</div>
                <input style={{ ...inp, textAlign: 'center', fontWeight: 700 }} type='number' min={50} max={5000} value={count} onChange={e => setCount(Number(e.target.value))} />
            </label>
            <div style={{ textAlign: 'center', marginTop: 16 }}>
                <div style={lbl}>CURRENT TICK</div>
                <div style={{ fontSize: 28, fontWeight: 700, color: '#0284c7' }}>{lastQuote || '---'}</div>
                <div style={{ fontSize: 13 }}>
                    {statusText}{' '}
                    <button style={btn} onClick={() => setAttempt(a => a + 1)}>Reconnect</button>
                </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center', margin: '16px 0' }}>
                {stats.pct.map((p, d) => {
                    const isCur = d === cur;
                    const has = stats.total > 0;
                    const bg = has && d === stats.most ? '#16a34a' : has && d === stats.least ? '#dc2626' : has && d === stats.second ? '#f59e0b' : 'var(--general-section-1)';
                    const fg = bg.startsWith('var') ? 'var(--text-general)' : '#fff';
                    return (
                        <div key={d} style={{ textAlign: 'center' }}>
                            <div style={{ width: 54, height: 54, borderRadius: '50%', border: `2px solid ${isCur ? '#0284c7' : '#94a3b8'}`, boxShadow: isCur ? '0 0 0 3px #bae6fd' : 'none', background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700 }}>{d}</div>
                            <div style={{ fontSize: 12, marginTop: 4 }}>{p.toFixed(2)}%</div>
                        </div>
                    );
                })}
            </div>
            {stats.total > 0 && (
                <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-general)', marginBottom: 6 }}>
                    <b style={{ color: '#16a34a' }}>●</b> most ({stats.most}) &nbsp;
                    <b style={{ color: '#dc2626' }}>●</b> least ({stats.least}) &nbsp;
                    <b style={{ color: '#f59e0b' }}>●</b> 2nd least ({stats.second}) &nbsp;
                    <b style={{ color: '#0284c7' }}>○</b> current digit
                </div>
            )}
            {tradeType === 'Even/Odd' && row('Even/Odd', stats.even, stats.odd)}
            {tradeType === 'Over/Under' && (
                <>
                    <div style={{ textAlign: 'center' }}>
                        Barrier: <select style={{ ...inp, width: 80, display: 'inline-block' }} value={barrier} onChange={e => setBarrier(Number(e.target.value))}>
                            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => <option key={n}>{n}</option>)}
                        </select>
                    </div>
                    {row('Under/Over', stats.under, stats.over)}
                </>
            )}
            {tradeType === 'Matches/Differs' && row('Matches/Differs', stats.total ? Math.round((stats.pct[cur ?? 0] / 100) * stats.total) : 0, stats.total - (stats.total ? Math.round((stats.pct[cur ?? 0] / 100) * stats.total) : 0))}
            <div style={{ display: 'flex', gap: 6, justifyContent: 'center', margin: '10px 0' }}>
                {digits.slice(-10).map((d, i) => (
                    <span key={i} style={{ width: 26, height: 26, borderRadius: 6, color: '#fff', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', background: d % 2 === 0 ? '#0d9488' : '#ef4444' }}>
                        {d % 2 === 0 ? 'E' : 'O'}
                    </span>
                ))}
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
                <label style={{ flex: 1, minWidth: 100 }}>
                    <div style={lbl}>TICKS (1-10)</div>
                    <input style={{ ...inp, textAlign: 'center' }} type='number' min={1} max={10} value={duration} onChange={e => setDuration(Number(e.target.value))} />
                </label>
                <label style={{ flex: 1, minWidth: 100 }}>
                    <div style={lbl}>STAKE</div>
                    <input style={{ ...inp, textAlign: 'center' }} type='number' min={0.35} step={0.1} value={stake} onChange={e => setStake(Number(e.target.value))} />
                </label>
                <label style={{ flex: 1, minWidth: 100 }}>
                    <div style={lbl}>NO OF TRADES (max {MAX_TRADES})</div>
                    <input style={{ ...inp, textAlign: 'center' }} type='number' min={1} max={MAX_TRADES} value={numTrades || ''} onChange={e => { e.target.value = e.target.value.replace(/^0+/, ''); setNumTrades(Number(e.target.value)); }} />
                </label>
            </div>
            {SIDES[tradeType].needsDigit && tradeType === 'Matches/Differs' && (
                <div style={{ textAlign: 'center', marginTop: 10 }}>
                    Digit: <select style={{ ...inp, width: 80, display: 'inline-block' }} value={barrier} onChange={e => setBarrier(Number(e.target.value))}>
                        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => <option key={n}>{n}</option>)}
                    </select>
                </div>
            )}
            <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
                {[SIDES[tradeType].a, SIDES[tradeType].b].map(([label, type, color]) => (
                    <button key={type} disabled={busy} onClick={() => placeTrades(type, label, SIDES[tradeType].needsDigit)} style={{ flex: 1, padding: '16px 0', border: 0, borderRadius: 8, background: color, color: '#fff', fontSize: 18, fontWeight: 700, display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1 }}>
                        {busy ? '...' : label}
                    </button>
                ))}
            </div>
            {message && <div style={{ marginTop: 10, color: '#b45309', textAlign: 'center', fontSize: 13 }}>{message}</div>}
            {trades.length > 0 && (
                <div style={{ marginTop: 14 }}>
                    <div style={lbl}>RECENT TRADES</div>
                    {trades.slice(0, 20).map(t => (
                        <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', background: 'var(--general-section-1)', borderRadius: 8, padding: '6px 12px', marginTop: 4, fontSize: 13, border: '1px solid var(--border-normal)' }}>
                            <span>{t.side} · {t.stake}</span>
                            <span style={{ color: t.status === 'won' ? '#16a34a' : t.status === 'lost' || t.status === 'error' ? '#dc2626' : '#64748b', fontWeight: 600 }}>
                                {t.status === 'open' ? 'Open...' : t.status === 'error' ? t.note : `${t.status === 'won' ? 'Won' : 'Lost'} ${t.profit?.toFixed(2)}`}
                            </span>
                        </div>
                    ))}
                </div>
            )}
            <div style={{ fontSize: 12, color: '#64748b', textAlign: 'center', marginTop: 12 }}>
                Trading involves risk and you can lose your stake. Test on a Demo account first.
            </div>
        </div>
        </div>
    );
};

const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: 1, color: 'var(--text-general)', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border-normal)', background: 'var(--general-section-1)', fontSize: 15, color: 'var(--text-general)' };
const card: React.CSSProperties = { background: 'var(--general-section-1)', borderRadius: 10, padding: '10px 18px', border: '1px solid var(--border-normal)', minWidth: 140, textAlign: 'center', fontSize: 15 };
const btn: React.CSSProperties = { border: '1px solid #0284c7', color: '#0284c7', background: 'var(--general-section-1)', borderRadius: 12, padding: '2px 10px', cursor: 'pointer', fontWeight: 600 };

export default BulkTrader;

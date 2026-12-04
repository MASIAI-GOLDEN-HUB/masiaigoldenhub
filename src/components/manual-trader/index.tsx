// @ts-nocheck
import React, { useEffect, useRef, useState } from 'react';
import { api_base } from '@/external/bot-skeleton';
import { isDemoAccount } from '@/utils/account-helpers';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';

const MARKETS = [
    ['1HZ10V', 'Volatility 10 (1s) Index'],
    ['1HZ25V', 'Volatility 25 (1s) Index'],
    ['1HZ50V', 'Volatility 50 (1s) Index'],
    ['1HZ75V', 'Volatility 75 (1s) Index'],
    ['1HZ100V', 'Volatility 100 (1s) Index'],
    ['R_10', 'Volatility 10 Index'],
    ['R_25', 'Volatility 25 Index'],
    ['R_50', 'Volatility 50 Index'],
    ['R_75', 'Volatility 75 Index'],
    ['R_100', 'Volatility 100 Index'],
];

// label, [button A label, type], [button B label, type], needs digit, allowed duration units
const TYPES: Record<string, any> = {
    'Rise/Fall': { a: ['Rise', 'CALL'], b: ['Fall', 'PUT'], digit: false, units: ['t', 's', 'm'] },
    'Even/Odd': { a: ['Even', 'DIGITEVEN'], b: ['Odd', 'DIGITODD'], digit: false, units: ['t'] },
    'Over/Under': { a: ['Over', 'DIGITOVER'], b: ['Under', 'DIGITUNDER'], digit: true, units: ['t'] },
    'Matches/Differs': { a: ['Matches', 'DIGITMATCH'], b: ['Differs', 'DIGITDIFF'], digit: true, units: ['t'] },
};
const UNIT_NAMES: Record<string, string> = { t: 'Ticks', s: 'Seconds', m: 'Minutes' };

type Row = { id: string; side: string; stake: number; status: 'open' | 'won' | 'lost' | 'error'; profit?: number; note?: string };

const ManualTrader = () => {
    const [symbol, setSymbol] = useState('R_100');
    const [type, setType] = useState('Rise/Fall');
    const [duration, setDuration] = useState(5);
    const [unit, setUnit] = useState('t');
    const [stake, setStake] = useState(1);
    const [digit, setDigit] = useState(5);
    const [price, setPrice] = useState('');
    const [lastDigits, setLastDigits] = useState<number[]>([]);
    const [quotes, setQuotes] = useState<Record<string, { payout?: number; ask?: number; error?: string }>>({});
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [rows, setRows] = useState<Row[]>([]);
    const subId = useRef<string | null>(null);
    const pip = useRef(2);

    const cfg = TYPES[type];

    // keep the duration unit valid for the chosen contract type
    useEffect(() => {
        if (!cfg.units.includes(unit)) setUnit(cfg.units[0]);
    }, [type]); // eslint-disable-line

    // live price from the public feed
    useEffect(() => {
        let alive = true;
        setLastDigits([]);
        const ws = new WebSocket(WS_URL);
        ws.onopen = () => ws.send(JSON.stringify({ ticks_history: symbol, end: 'latest', count: 20, style: 'ticks', subscribe: 1 }));
        ws.onmessage = e => {
            if (!alive) return;
            try {
                const d = JSON.parse(e.data);
                if (d.subscription?.id) subId.current = d.subscription.id;
                if (typeof d.pip_size === 'number') pip.current = d.pip_size;
                if (d.msg_type === 'history' && d.history?.prices) {
                    const ps = d.history.prices.map(Number);
                    setPrice(ps[ps.length - 1].toFixed(pip.current));
                    setLastDigits(ps.map((p: number) => Number(p.toFixed(pip.current).slice(-1))));
                }
                if (d.msg_type === 'tick' && d.tick) {
                    if (typeof d.tick.pip_size === 'number') pip.current = d.tick.pip_size;
                    const q = Number(d.tick.quote);
                    setPrice(q.toFixed(pip.current));
                    setLastDigits(prev => [...prev, Number(q.toFixed(pip.current).slice(-1))].slice(-20));
                }
            } catch {
                /* ignore */
            }
        };
        return () => {
            alive = false;
            try {
                if (ws.readyState === WebSocket.OPEN && subId.current) ws.send(JSON.stringify({ forget: subId.current }));
                ws.close();
            } catch {
                /* noop */
            }
        };
    }, [symbol]);

    const params = (contractType: string) => {
        const p: any = {
            amount: Number(stake),
            basis: 'stake',
            contract_type: contractType,
            currency: api_base?.account_info?.currency || 'USD',
            duration: Math.max(1, Math.floor(Number(duration)) || 1),
            duration_unit: unit,
            underlying_symbol: symbol,
        };
        if (cfg.digit) p.barrier = String(digit);
        return p;
    };

    // payout preview for both buttons (needs a logged-in connection)
    useEffect(() => {
        if (!api_base?.api || !api_base.is_authorized || !(Number(stake) > 0)) {
            setQuotes({});
            return;
        }
        let cancelled = false;
        const timer = setTimeout(async () => {
            for (const [, ct] of [cfg.a, cfg.b]) {
                try {
                    const r: any = await api_base.api.send({ proposal: 1, ...params(ct) });
                    if (cancelled) return;
                    const err = r?.error;
                    setQuotes(q => ({
                        ...q,
                        [ct]: err ? { error: err.message } : { payout: Number(r.proposal.payout), ask: Number(r.proposal.ask_price) },
                    }));
                } catch (e: any) {
                    if (!cancelled) setQuotes(q => ({ ...q, [ct]: { error: e?.error?.message || e?.message || 'Unavailable' } }));
                }
            }
        }, 600);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [symbol, type, duration, unit, stake, digit]); // eslint-disable-line

    // result tracking
    useEffect(() => {
        if (!api_base?.api?.onMessage) return;
        const sub = api_base.api.onMessage().subscribe(({ data }: any) => {
            if (data?.msg_type !== 'proposal_open_contract') return;
            const c = data.proposal_open_contract;
            if (!c?.contract_id) return;
            const id = String(c.contract_id);
            setRows(prev =>
                prev.map(r =>
                    r.id === id
                        ? c.is_sold
                            ? { ...r, status: Number(c.profit) >= 0 ? 'won' : 'lost', profit: Number(c.profit) }
                            : { ...r, profit: Number(c.profit) }
                        : r
                )
            );
        });
        return () => sub?.unsubscribe?.();
    }, []);

    const buy = async (label: string, contractType: string) => {
        setMessage('');
        if (!api_base?.api || !api_base.is_authorized) return setMessage('Please log in first (top right) to trade.');
        if (!(Number(stake) > 0)) return setMessage('Enter a stake greater than 0.');
        const loginid = api_base.account_info?.loginid || '';
        const currency = api_base.account_info?.currency || 'USD';
        if (!isDemoAccount(loginid)) {
            if (!window.confirm(`REAL ACCOUNT (${loginid})\n\n${label} for ${stake} ${currency}?`)) return;
        }
        setBusy(true);
        try {
            const p = params(contractType);
            const r: any = await api_base.api.send({ buy: '1', price: p.amount, parameters: p });
            if (r?.error) throw r.error;
            const id = String(r.buy.contract_id);
            setRows(prev => [{ id, side: label, stake: p.amount, status: 'open' as const }, ...prev].slice(0, 30));
            api_base.api.send({ proposal_open_contract: 1, contract_id: r.buy.contract_id, subscribe: 1 }).catch?.(() => {});
        } catch (e: any) {
            const note = e?.message || e?.error?.message || 'Trade failed';
            setMessage(note);
            setRows(prev => [{ id: `e${Date.now()}`, side: label, stake: Number(stake), status: 'error' as const, note }, ...prev].slice(0, 30));
        }
        setBusy(false);
    };

    const quoteText = (ct: string) => {
        const q = quotes[ct];
        if (!q) return 'Log in to see payout';
        if (q.error) return q.error;
        return `Payout ${q.payout?.toFixed(2)} · Profit ${(q.payout! - q.ask!).toFixed(2)}`;
    };

    return (
        <div>
            <div style={{ padding: 16, background: '#f5f8fb', borderRadius: 16, color: '#0f172a', maxWidth: 700, margin: '12px auto' }}>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <label style={{ flex: 1, minWidth: 200 }}>
                        <div style={lbl}>MARKET</div>
                        <select style={inp} value={symbol} onChange={e => setSymbol(e.target.value)}>
                            {MARKETS.map(([s, n]) => <option key={s} value={s}>{n}</option>)}
                        </select>
                    </label>
                    <label style={{ flex: 1, minWidth: 200 }}>
                        <div style={lbl}>TRADE TYPE</div>
                        <select style={inp} value={type} onChange={e => setType(e.target.value)}>
                            {Object.keys(TYPES).map(t => <option key={t}>{t}</option>)}
                        </select>
                    </label>
                </div>

                <div style={{ textAlign: 'center', margin: '14px 0 6px' }}>
                    <div style={lbl}>CURRENT PRICE</div>
                    <div style={{ fontSize: 30, fontWeight: 700, color: '#0284c7' }}>{price || '---'}</div>
                    <div style={{ display: 'flex', gap: 4, justifyContent: 'center', marginTop: 6 }}>
                        {lastDigits.slice(-12).map((d, i) => (
                            <span key={i} style={{ width: 22, height: 22, borderRadius: 11, background: i === lastDigits.slice(-12).length - 1 ? '#0284c7' : '#e2e8f0', color: i === lastDigits.slice(-12).length - 1 ? '#fff' : '#334155', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{d}</span>
                        ))}
                    </div>
                </div>

                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 10 }}>
                    <label style={{ flex: 1, minWidth: 120 }}>
                        <div style={lbl}>DURATION</div>
                        <input style={{ ...inp, textAlign: 'center' }} type='number' min={1} value={duration} onChange={e => setDuration(Number(e.target.value))} />
                    </label>
                    <label style={{ flex: 1, minWidth: 120 }}>
                        <div style={lbl}>UNIT</div>
                        <select style={inp} value={unit} onChange={e => setUnit(e.target.value)}>
                            {cfg.units.map((u: string) => <option key={u} value={u}>{UNIT_NAMES[u]}</option>)}
                        </select>
                    </label>
                    <label style={{ flex: 1, minWidth: 120 }}>
                        <div style={lbl}>STAKE</div>
                        <input style={{ ...inp, textAlign: 'center' }} type='number' min={0.35} step={0.1} value={stake} onChange={e => setStake(Number(e.target.value))} />
                    </label>
                    {cfg.digit && (
                        <label style={{ flex: 1, minWidth: 100 }}>
                            <div style={lbl}>DIGIT</div>
                            <select style={inp} value={digit} onChange={e => setDigit(Number(e.target.value))}>
                                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => <option key={n}>{n}</option>)}
                            </select>
                        </label>
                    )}
                </div>

                <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
                    {[cfg.a, cfg.b].map(([label, ct], i) => (
                        <div key={ct} style={{ flex: 1 }}>
                            <button disabled={busy} onClick={() => buy(label, ct)} style={{ width: '100%', padding: '16px 0', border: 0, borderRadius: 8, background: i === 0 ? '#0d9488' : '#ef4444', color: '#fff', fontSize: 18, fontWeight: 700, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1 }}>
                                {label}
                            </button>
                            <div style={{ fontSize: 12, textAlign: 'center', color: '#64748b', marginTop: 4 }}>{quoteText(ct)}</div>
                        </div>
                    ))}
                </div>
                {message && <div style={{ marginTop: 10, color: '#b45309', textAlign: 'center', fontSize: 13 }}>{message}</div>}

                {rows.length > 0 && (
                    <div style={{ marginTop: 14 }}>
                        <div style={lbl}>YOUR TRADES</div>
                        {rows.map(t => (
                            <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', background: '#fff', borderRadius: 8, padding: '6px 12px', marginTop: 4, fontSize: 13, border: '1px solid #e2e8f0' }}>
                                <span>{t.side} · {t.stake}</span>
                                <span style={{ fontWeight: 600, color: t.status === 'won' ? '#16a34a' : t.status === 'lost' || t.status === 'error' ? '#dc2626' : '#64748b' }}>
                                    {t.status === 'error' ? t.note : t.status === 'open' ? `Open${t.profit !== undefined ? ` · ${t.profit.toFixed(2)}` : '...'}` : `${t.status === 'won' ? 'Won' : 'Lost'} ${t.profit?.toFixed(2)}`}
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

const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: 1, color: '#475569', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 15 };

export default ManualTrader;

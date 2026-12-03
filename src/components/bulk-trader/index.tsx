// @ts-nocheck
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';

const MARKETS = [
    { symbol: '1HZ10V', name: 'Volatility 10 (1s) Index' },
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

const lastDigit = (quote: number, pip: number) => Number(quote.toFixed(pip).slice(-1));

const BulkTrader = () => {
    const [symbol, setSymbol] = useState('R_100');
    const [tradeType, setTradeType] = useState('Even/Odd');
    const [count, setCount] = useState(1000);
    const [barrier, setBarrier] = useState(5);
    const [digits, setDigits] = useState<number[]>([]);
    const [lastQuote, setLastQuote] = useState<string>('');
    const [status, setStatus] = useState<'connecting' | 'live' | 'error'>('connecting');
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

    const stats = useMemo(() => {
        const total = digits.length || 1;
        const counts = Array(10).fill(0);
        digits.forEach(d => counts[d]++);
        const pct = counts.map(c => (c / total) * 100);
        const even = digits.filter(d => d % 2 === 0).length;
        const over = digits.filter(d => d > barrier).length;
        const under = digits.filter(d => d < barrier).length;
        const max = Math.max(...pct);
        const min = Math.min(...pct);
        return { pct, even, odd: digits.length - even, over, under, equal: digits.length - over - under, max, min, total: digits.length };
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
        <div style={{ padding: 16, background: '#f5f8fb', borderRadius: 16, color: '#0f172a', maxWidth: 1000, margin: '12px auto' }}>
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
                    const bg = p === stats.max && stats.total ? '#16a34a' : p === stats.min && stats.total ? '#dc2626' : '#fff';
                    const fg = bg === '#fff' ? '#0f172a' : '#fff';
                    return (
                        <div key={d} style={{ textAlign: 'center' }}>
                            <div style={{ width: 54, height: 54, borderRadius: '50%', border: `2px solid ${isCur ? '#0284c7' : '#94a3b8'}`, boxShadow: isCur ? '0 0 0 3px #bae6fd' : 'none', background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700 }}>{d}</div>
                            <div style={{ fontSize: 12, marginTop: 4 }}>{p.toFixed(2)}%</div>
                        </div>
                    );
                })}
            </div>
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
            <div style={{ fontSize: 12, color: '#64748b', textAlign: 'center', marginTop: 12 }}>
                Live statistics only. Bulk order placement will be enabled in the next stage. Trading involves risk; use a demo account first.
            </div>
        </div>
    );
};

const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: 1, color: '#475569', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 15 };
const card: React.CSSProperties = { background: '#fff', borderRadius: 10, padding: '10px 18px', border: '1px solid #e2e8f0', minWidth: 140, textAlign: 'center' };
const btn: React.CSSProperties = { border: '1px solid #0284c7', color: '#0284c7', background: '#fff', borderRadius: 12, padding: '2px 10px', cursor: 'pointer', fontWeight: 600 };

export default BulkTrader;

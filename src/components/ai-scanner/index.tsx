// @ts-nocheck
import React, { useEffect, useMemo, useRef, useState } from 'react';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';

const MARKETS: [string, string][] = [
    ['1HZ10V', 'Volatility 10 (1s)'],
    ['1HZ25V', 'Volatility 25 (1s)'],
    ['1HZ50V', 'Volatility 50 (1s)'],
    ['1HZ75V', 'Volatility 75 (1s)'],
    ['1HZ100V', 'Volatility 100 (1s)'],
    ['R_10', 'Volatility 10'],
    ['R_25', 'Volatility 25'],
    ['R_50', 'Volatility 50'],
    ['R_75', 'Volatility 75'],
    ['R_100', 'Volatility 100'],
];

const lastDigit = (q: number, pip: number) => Number(q.toFixed(pip).slice(-1));

const AIScanner = () => {
    const [windowSize, setWindowSize] = useState(1000);
    const [attempt, setAttempt] = useState(0);
    const [status, setStatus] = useState<'connecting' | 'live' | 'error'>('connecting');
    const [data, setData] = useState<Record<string, number[]>>({});
    const [sortBy, setSortBy] = useState<'spread' | 'name'>('spread');
    const store = useRef<Record<string, number[]>>({});
    const pips = useRef<Record<string, number>>({});
    const subIds = useRef<string[]>([]);
    const dirty = useRef(false);

    const size = Math.min(Math.max(Math.floor(windowSize) || 1000, 50), 5000);

    useEffect(() => {
        let alive = true;
        store.current = {};
        setData({});
        setStatus('connecting');
        const ws = new WebSocket(WS_URL);
        ws.onopen = () => {
            MARKETS.forEach(([sym], i) =>
                ws.send(JSON.stringify({ ticks_history: sym, end: 'latest', count: size, style: 'ticks', subscribe: 1, req_id: i + 1 }))
            );
        };
        ws.onmessage = e => {
            if (!alive) return;
            try {
                const d = JSON.parse(e.data);
                if (d.error) return;
                if (d.subscription?.id && !subIds.current.includes(d.subscription.id)) subIds.current.push(d.subscription.id);
                if (d.msg_type === 'history' && d.history?.prices) {
                    const sym = d.echo_req?.ticks_history || MARKETS[(d.req_id || 1) - 1]?.[0];
                    if (!sym) return;
                    const pip = typeof d.pip_size === 'number' ? d.pip_size : 2;
                    pips.current[sym] = pip;
                    store.current[sym] = d.history.prices.map((p: any) => lastDigit(Number(p), pip));
                    dirty.current = true;
                } else if (d.msg_type === 'tick' && d.tick) {
                    const sym = d.tick.symbol;
                    const pip = typeof d.tick.pip_size === 'number' ? d.tick.pip_size : pips.current[sym] ?? 2;
                    pips.current[sym] = pip;
                    const arr = store.current[sym] || (store.current[sym] = []);
                    arr.push(lastDigit(Number(d.tick.quote), pip));
                    if (arr.length > size) arr.shift();
                    dirty.current = true;
                }
            } catch {
                /* ignore malformed frames */
            }
        };
        ws.onerror = () => alive && setStatus('error');
        // refresh the screen at most twice a second
        const timer = setInterval(() => {
            if (dirty.current) {
                dirty.current = false;
                setData({ ...store.current });
                setStatus('live');
            }
        }, 500);
        return () => {
            alive = false;
            clearInterval(timer);
            try {
                if (ws.readyState === WebSocket.OPEN) subIds.current.forEach(id => ws.send(JSON.stringify({ forget: id })));
                ws.close();
            } catch {
                /* noop */
            }
            subIds.current = [];
        };
    }, [size, attempt]);

    const rows = useMemo(() => {
        const out = MARKETS.map(([sym, name]) => {
            const digits = data[sym] || [];
            const n = digits.length;
            if (!n) return { sym, name, n: 0 } as any;
            const counts = Array(10).fill(0);
            digits.forEach(d => counts[d]++);
            const pct = counts.map(c => (c / n) * 100);
            const order = [...Array(10).keys()].sort((a, b) => pct[a] - pct[b]); // least -> most
            const least = order[0];
            const second = order[1];
            const most = order[9];
            const cur = digits[n - 1];
            const recent = digits.slice(-20);
            const coldLeast = !recent.includes(least);
            return { sym, name, n, pct, least, second, most, cur, spread: pct[most] - pct[least], coldLeast };
        });
        return sortBy === 'spread' ? out.sort((a, b) => (b.spread ?? -1) - (a.spread ?? -1)) : out;
    }, [data, sortBy]);

    const sel: React.CSSProperties = { padding: '8px 10px', borderRadius: 6, border: '1px solid #334155', background: '#111a2e', color: '#e2e8f0' };

    return (
        <div style={{ background: '#0b1220', borderRadius: 12, color: '#e2e8f0', padding: 14 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
                <div>
                    <div style={{ fontSize: 11, letterSpacing: 2, color: '#38bdf8', fontWeight: 700 }}>LIVE DIGIT DISTRIBUTION</div>
                    <div style={{ fontSize: 26, fontWeight: 700 }}>AI Scanner</div>
                </div>
                <label style={{ marginLeft: 'auto' }}>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>TICKS WINDOW (50-5000)</div>
                    <input style={{ ...sel, width: 110 }} type='number' min={50} max={5000} value={windowSize} onChange={e => setWindowSize(Number(e.target.value))} />
                </label>
                <label>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>SORT</div>
                    <select style={sel} value={sortBy} onChange={e => setSortBy(e.target.value as any)}>
                        <option value='spread'>Biggest spread first</option>
                        <option value='name'>Market order</option>
                    </select>
                </label>
                <button style={{ ...sel, cursor: 'pointer' }} onClick={() => setAttempt(a => a + 1)}>Reconnect</button>
                <span style={{ fontSize: 12, color: status === 'live' ? '#22c55e' : '#f59e0b' }}>
                    {status === 'live' ? '● Live' : status === 'error' ? 'Disconnected' : 'Connecting...'}
                </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,300px),1fr))', gap: 12 }}>
                {rows.map((r: any) => (
                    <div key={r.sym} style={{ background: '#111a2e', border: '1px solid #1e293b', borderRadius: 12, padding: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                            <div style={{ fontWeight: 700 }}>{r.name}</div>
                            <div style={{ fontSize: 12, color: '#94a3b8' }}>{r.n ? `${r.n} ticks` : 'loading...'}</div>
                        </div>
                        {r.n > 0 && (
                            <>
                                <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 70, margin: '10px 0 4px' }}>
                                    {r.pct.map((p: number, d: number) => {
                                        const h = Math.max(4, (p / Math.max(...r.pct)) * 64);
                                        const color = d === r.least ? '#ef4444' : d === r.second ? '#f97316' : d === r.most ? '#22c55e' : '#334155';
                                        return (
                                            <div key={d} style={{ flex: 1, textAlign: 'center' }}>
                                                <div style={{ height: h, background: color, borderRadius: 3, outline: d === r.cur ? '2px solid #38bdf8' : 'none' }} />
                                                <div style={{ fontSize: 11, color: d === r.cur ? '#38bdf8' : '#94a3b8', fontWeight: d === r.cur ? 700 : 400 }}>{d}</div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.6 }}>
                                    <span style={{ color: '#ef4444' }}>Least: {r.least} ({r.pct[r.least].toFixed(1)}%)</span>
                                    {' · '}
                                    <span style={{ color: '#f97316' }}>2nd least: {r.second} ({r.pct[r.second].toFixed(1)}%)</span>
                                    {' · '}
                                    <span style={{ color: '#22c55e' }}>Most: {r.most} ({r.pct[r.most].toFixed(1)}%)</span>
                                    <br />
                                    Current digit <b style={{ color: '#38bdf8' }}>{r.cur}</b> · Spread {r.spread.toFixed(1)} pts
                                    {r.cur === r.least && <span style={{ color: '#fbbf24' }}> · now on least digit</span>}
                                    {r.cur === r.second && <span style={{ color: '#fbbf24' }}> · now on 2nd-least digit</span>}
                                    {r.coldLeast && <span style={{ color: '#fbbf24' }}> · least digit absent for 20 ticks</span>}
                                </div>
                            </>
                        )}
                    </div>
                ))}
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 14, lineHeight: 1.5 }}>
                The scanner describes what has already happened. Each new digit is independent, so a digit being rare or absent does not mean it is due.
                This is information only and not a guarantee of profit. Trading involves risk.
            </div>
        </div>
    );
};

export default AIScanner;

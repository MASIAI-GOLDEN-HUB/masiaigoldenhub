import React, { useEffect, useMemo, useState } from 'react';

// The tool tries the first address, and if it can't connect it switches to the
// second one automatically.
const WS_URLS = [
    'wss://api.derivws.com/trading/v1/options/ws/public',
    'wss://ws.derivws.com/websockets/v3?app_id=1089',
];

const SYMBOLS = [
    { value: 'R_10', label: 'Volatility 10 Index' },
    { value: 'R_25', label: 'Volatility 25 Index' },
    { value: 'R_50', label: 'Volatility 50 Index' },
    { value: 'R_75', label: 'Volatility 75 Index' },
    { value: 'R_100', label: 'Volatility 100 Index' },
    { value: '1HZ10V', label: 'Volatility 10 (1s) Index' },
    { value: '1HZ15V', label: 'Volatility 15 (1s) Index' },
    { value: '1HZ25V', label: 'Volatility 25 (1s) Index' },
    { value: '1HZ30V', label: 'Volatility 30 (1s) Index' },
    { value: '1HZ50V', label: 'Volatility 50 (1s) Index' },
    { value: '1HZ75V', label: 'Volatility 75 (1s) Index' },
    { value: '1HZ90V', label: 'Volatility 90 (1s) Index' },
    { value: '1HZ100V', label: 'Volatility 100 (1s) Index' },
];

const C = {
    green: '#16a36a',
    red: '#e5383b',
    blue: '#2563eb',
    orange: '#f59e0b',
    grey: '#9ca3af',
    text: '#1f2937',
    muted: '#6b7280',
    card: '#f3f4f6',
    border: '#d1d5db',
};

type Item = { label: string; color: string };

const lastDigitOf = (value: number | string, pip: number) => {
    const s = Number(value).toFixed(Math.max(0, pip));
    return Number(s[s.length - 1]) || 0;
};

function Bar({ pct, color }: { pct: number; color: string }) {
    return (
        <div style={{ height: 8, background: '#e5e7eb', borderRadius: 4, overflow: 'hidden', marginTop: 8 }}>
            <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: color }} />
        </div>
    );
}

function StatCard({ title, count, pct, color }: { title: string; count: number; pct: number; color: string }) {
    return (
        <div style={{ flex: '1 1 140px', background: C.card, borderRadius: 12, padding: 14, textAlign: 'center' }}>
            <div style={{ fontSize: 14, color: C.text }}>{title}</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: C.text }}>
                {count} <span style={{ fontSize: 13, fontWeight: 400, color: C.muted }}>({pct.toFixed(1)}%)</span>
            </div>
            <Bar pct={pct} color={color} />
        </div>
    );
}

function Recent({
    title,
    items,
    expanded,
    onToggle,
}: {
    title: string;
    items: Item[];
    expanded: boolean;
    onToggle: () => void;
}) {
    const shown = expanded ? items.slice(-40) : items.slice(-10);
    return (
        <div style={{ marginTop: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: C.text }}>{title}</strong>
                <button
                    onClick={onToggle}
                    style={{
                        background: C.blue,
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        padding: '4px 10px',
                        fontSize: 12,
                        cursor: 'pointer',
                    }}
                >
                    {expanded ? 'Less' : 'More'}
                </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {shown.map((it, i) => (
                    <span
                        key={i}
                        style={{
                            width: 26,
                            height: 26,
                            borderRadius: '50%',
                            background: it.color,
                            color: '#fff',
                            fontSize: 12,
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        {it.label}
                    </span>
                ))}
            </div>
        </div>
    );
}

const selectStyle = {
    width: '100%',
    padding: 10,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    fontSize: 15,
    background: '#fff',
    color: C.text,
} as const;

export function AnalysisTool() {
    const [symbol, setSymbol] = useState('1HZ10V');
    const [tickCount, setTickCount] = useState(1000);
    const [tickInput, setTickInput] = useState('1000');
    const [digits, setDigits] = useState<number[]>([]);
    const [latestPrice, setLatestPrice] = useState('---');
    const [status, setStatus] = useState('Connecting...');
    const [barrier, setBarrier] = useState(5);
    const [matchDigit, setMatchDigit] = useState(5);
    const [expanded, setExpanded] = useState({ eo: false, ou: false, md: false });
    const [isMobile, setIsMobile] = useState<boolean>(() =>
        typeof window !== 'undefined' ? window.innerWidth <= 640 : false
    );

    useEffect(() => {
        const handleResize = () => {
            setIsMobile(window.innerWidth <= 640);
        };
        handleResize();
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    useEffect(() => {
        let active = true;
        let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
        let ws: WebSocket | null = null;
        let urlIndex = 0;

        setDigits([]);
        setLatestPrice('---');
        setStatus('Connecting...');

        const connect = () => {
            if (!active) return;

            let opened = false;
            const socket = new WebSocket(WS_URLS[urlIndex]);
            ws = socket;

            socket.onopen = () => {
                if (!active) return;
                opened = true;
                setStatus('Live');
                socket.send(
                    JSON.stringify({
                        ticks_history: symbol,
                        end: 'latest',
                        count: tickCount,
                        style: 'ticks',
                        subscribe: 1,
                    })
                );
            };

            socket.onmessage = event => {
                if (!active) return;
                try {
                    const data = JSON.parse(event.data);
                    if (data.error) {
                        setStatus(`Error: ${data.error.message}`);
                        return;
                    }
                    const pipSize =
                        typeof data.pip_size === 'number'
                            ? data.pip_size
                            : data.tick?.pip_size ?? 2;

                    if (data.msg_type === 'history' && Array.isArray(data.history?.prices)) {
                        const prices: (number | string)[] = data.history.prices;
                        setDigits(prices.map(q => lastDigitOf(q, pipSize)).slice(-tickCount));
                        if (prices.length > 0) {
                            setLatestPrice(
                                Number(prices[prices.length - 1]).toFixed(Math.max(0, pipSize))
                            );
                        }
                    } else if (data.msg_type === 'tick' && data.tick?.quote !== undefined) {
                        const d = lastDigitOf(data.tick.quote, pipSize);
                        setLatestPrice(Number(data.tick.quote).toFixed(Math.max(0, pipSize)));
                        setDigits(prev => [...prev.slice(-(tickCount - 1)), d]);
                    }
                } catch {
                    // ignore malformed frames
                }
            };

            socket.onerror = () => {
                if (active) setStatus('Connection error');
            };

            socket.onclose = () => {
                if (!active) return;
                if (!opened) urlIndex = (urlIndex + 1) % WS_URLS.length;
                setStatus('Reconnecting...');
                reconnectTimer = setTimeout(connect, 2000);
            };
        };

        connect();

        return () => {
            active = false;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
                ws.close();
            }
        };
    }, [symbol, tickCount]);

    const applyTickInput = () => {
        const n = Math.min(5000, Math.max(50, Math.round(Number(tickInput)) || tickCount));
        setTickInput(String(n));
        setTickCount(n);
    };

    const total = digits.length;
    const lastDigit = total ? digits[total - 1] : null;

    const stats = useMemo(() => {
        const counts = Array(10).fill(0) as number[];
        digits.forEach(d => {
            counts[d] += 1;
        });
        const pct = (n: number) => (digits.length ? (n / digits.length) * 100 : 0);
        const percents = counts.map(pct);
        const order = [...Array(10).keys()].sort((a, b) => counts[b] - counts[a]);
        const colors: Record<number, string> = {};
        if (digits.length) {
            colors[order[0]] = C.green;
            colors[order[1]] = C.blue;
            colors[order[8]] = C.orange;
            colors[order[9]] = C.red;
        }
        const even = digits.filter(d => d % 2 === 0).length;
        const odd = digits.length - even;
        const under = digits.filter(d => d < barrier).length;
        const equal = digits.filter(d => d === barrier).length;
        const over = digits.length - under - equal;
        const matches = counts[matchDigit];
        const differs = digits.length - matches;
        return { counts, percents, colors, even, odd, under, equal, over, matches, differs, pct };
    }, [digits, barrier, matchDigit]);

    const eoItems: Item[] = digits.map(d => (d % 2 === 0 ? { label: 'E', color: C.green } : { label: 'O', color: C.red }));
    const ouItems: Item[] = digits.map(d =>
        d < barrier ? { label: 'U', color: C.green } : d === barrier ? { label: '=', color: C.grey } : { label: 'O', color: C.red }
    );
    const mdItems: Item[] = digits.map(d => (d === matchDigit ? { label: 'M', color: C.green } : { label: 'D', color: C.red }));

    const isLive = status === 'Live';
    const toggle = (key: 'eo' | 'ou' | 'md') => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));
    const sectionTitle = { fontSize: 18, fontWeight: 700, color: C.text, margin: '0 0 12px' } as const;
    const divider = { borderTop: `1px solid ${C.border}`, margin: '22px 0' } as const;

    const renderDigitBubble = (d: number) => {
        const p = stats.percents[d];
        const fill = stats.colors[d];
        const isCurrent = d === lastDigit;
        const circleSize = isMobile ? 50 : 58;

        return (
            <div key={d} style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
                {isCurrent && (
                    <div
                        style={{
                            position: 'absolute',
                            top: -12,
                            width: 0,
                            height: 0,
                            borderLeft: '8px solid transparent',
                            borderRight: '8px solid transparent',
                            borderTop: `10px solid ${C.blue}`,
                        }}
                    />
                )}
                <div
                    style={{
                        width: circleSize,
                        height: circleSize,
                        borderRadius: '50%',
                        background: fill || '#fff',
                        color: fill ? '#fff' : C.text,
                        border: `2px solid ${isCurrent ? C.blue : fill || C.border}`,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        lineHeight: 1.15,
                    }}
                >
                    <span style={{ fontSize: isMobile ? 18 : 20, fontWeight: 700 }}>{d}</span>
                    <span style={{ fontSize: isMobile ? 10 : 11 }}>{p.toFixed(1)}%</span>
                </div>
            </div>
        );
    };

    return (
        <div style={{ padding: 16, maxWidth: 900, margin: '0 auto', fontFamily: 'inherit', color: C.text }}>
            <div style={{ textAlign: 'right', fontSize: 13, fontWeight: 600, color: isLive ? C.green : C.orange }}>
                {isLive ? 'Live' : status}
            </div>

            <label style={{ display: 'block', fontWeight: 600, margin: '4px 0 8px' }}>Select Market:</label>
            <select value={symbol} onChange={e => setSymbol(e.target.value)} style={selectStyle}>
                {SYMBOLS.map(s => (
                    <option key={s.value} value={s.value}>
                        {s.label}
                    </option>
                ))}
            </select>

            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: '#eef2f7',
                    borderRadius: 12,
                    padding: '18px 20px',
                    margin: '14px 0',
                }}
            >
                <span style={{ fontSize: 28, fontWeight: 700 }}>{latestPrice}</span>
                <span style={{ fontSize: 36, fontWeight: 700, color: C.blue }}>{lastDigit ?? '-'}</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                <strong>Ticks window:</strong>
                <input
                    type="number"
                    min={50}
                    max={5000}
                    value={tickInput}
                    onChange={e => setTickInput(e.target.value)}
                    onBlur={applyTickInput}
                    onKeyDown={e => {
                        if (e.key === 'Enter') applyTickInput();
                    }}
                    style={{ width: 110, padding: 8, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 15 }}
                />
                <span style={{ fontSize: 12, color: C.muted }}>(50–5000)</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontSize: 16 }}>Last {tickCount} ticks digit distribution</span>
                <span style={{ background: C.card, borderRadius: 6, padding: '4px 8px', fontSize: 12, color: C.muted }}>
                    {total}/{tickCount}
                </span>
            </div>

            {isMobile ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 10 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 }}>
                        {[0, 1, 2, 3, 4].map(renderDigitBubble)}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 }}>
                        {[5, 6, 7, 8, 9].map(renderDigitBubble)}
                    </div>
                </div>
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, minmax(0, 1fr))', gap: 12, paddingTop: 10 }}>
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(renderDigitBubble)}
                </div>
            )}

            <div style={{ textAlign: 'center', fontSize: 12, color: C.muted, marginTop: 12 }}>
                <span style={{ color: C.blue }}>current digit</span> / <span style={{ color: C.green }}>most</span> /{' '}
                <span style={{ color: C.red }}>least</span> frequency
            </div>

            <div style={divider} />

            <h3 style={sectionTitle}>Even/Odd</h3>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <StatCard title="Even" count={stats.even} pct={stats.pct(stats.even)} color={C.green} />
                <StatCard title="Odd" count={stats.odd} pct={stats.pct(stats.odd)} color={C.red} />
            </div>
            <Recent title="Recent E/O" items={eoItems} expanded={expanded.eo} onToggle={() => toggle('eo')} />

            <div style={divider} />

            <h3 style={sectionTitle}>Over/Under</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <strong>Over/Under:</strong>
                <select
                    value={barrier}
                    onChange={e => setBarrier(Number(e.target.value))}
                    style={{ ...selectStyle, width: 'auto', minWidth: 90, flex: '1 1 120px' }}
                >
                    {Array.from({ length: 10 }, (_, i) => (
                        <option key={i} value={i}>
                            {i}
                        </option>
                    ))}
                </select>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <StatCard title="Under" count={stats.under} pct={stats.pct(stats.under)} color={C.green} />
                <StatCard title="Equal" count={stats.equal} pct={stats.pct(stats.equal)} color={C.grey} />
                <StatCard title="Over" count={stats.over} pct={stats.pct(stats.over)} color={C.red} />
            </div>
            <Recent title="Recent U/= /O" items={ouItems} expanded={expanded.ou} onToggle={() => toggle('ou')} />

            <div style={divider} />

            <h3 style={sectionTitle}>Matches/Differs</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <strong>Digit:</strong>
                <select
                    value={matchDigit}
                    onChange={e => setMatchDigit(Number(e.target.value))}
                    style={{ ...selectStyle, width: 'auto', minWidth: 90, flex: '1 1 120px' }}
                >
                    {Array.from({ length: 10 }, (_, i) => (
                        <option key={i} value={i}>
                            {i}
                        </option>
                    ))}
                </select>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <StatCard title="Matches" count={stats.matches} pct={stats.pct(stats.matches)} color={C.green} />
                <StatCard title="Differs" count={stats.differs} pct={stats.pct(stats.differs)} color={C.red} />
            </div>
            <Recent title="Recent M/D" items={mdItems} expanded={expanded.md} onToggle={() => toggle('md')} />
        </div>
    );
}

export default AnalysisTool;

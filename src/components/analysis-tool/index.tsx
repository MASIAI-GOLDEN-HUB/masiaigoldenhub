import { useEffect, useMemo, useState } from 'react';

// If the status below keeps showing "Reconnecting...", this address may be the
// problem; tell me and we will switch it to Deriv's newer public endpoint.
const WS_URL = 'wss://ws.derivws.com/websockets/v3?app_id=1089';

const SYMBOLS = [
    { value: 'R_10', label: 'Volatility 10 Index' },
    { value: 'R_25', label: 'Volatility 25 Index' },
    { value: 'R_50', label: 'Volatility 50 Index' },
    { value: 'R_75', label: 'Volatility 75 Index' },
    { value: 'R_100', label: 'Volatility 100 Index' },
    { value: '1HZ10V', label: 'Volatility 10 (1s) Index' },
    { value: '1HZ100V', label: 'Volatility 100 (1s) Index' },
];

const TICK_COUNTS = [100, 250, 500, 1000];

export function AnalysisTool() {
    const [symbol, setSymbol] = useState('R_100');
    const [tickCount, setTickCount] = useState(500);
    const [digits, setDigits] = useState<number[]>([]);
    const [latestPrice, setLatestPrice] = useState('---');
    const [status, setStatus] = useState('Connecting...');

    useEffect(() => {
        let active = true;
        let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
        let ws: WebSocket | null = null;

        setDigits([]);
        setLatestPrice('---');
        setStatus('Connecting...');

        const connect = () => {
            if (!active) return;

            const socket = new WebSocket(WS_URL);
            ws = socket;

            socket.onopen = () => {
                if (!active) return;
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
                        const parsed = prices.map(q => {
                            const s = Number(q).toFixed(Math.max(0, pipSize));
                            return Number(s[s.length - 1]) || 0;
                        });
                        setDigits(parsed.slice(-tickCount));
                        if (prices.length > 0) {
                            setLatestPrice(
                                Number(prices[prices.length - 1]).toFixed(Math.max(0, pipSize))
                            );
                        }
                    } else if (data.msg_type === 'tick' && data.tick?.quote !== undefined) {
                        const s = Number(data.tick.quote).toFixed(Math.max(0, pipSize));
                        const d = Number(s[s.length - 1]) || 0;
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

    // Count how often each last digit (0-9) appeared.
    const stats = useMemo(() => {
        const counts = Array(10).fill(0) as number[];
        digits.forEach(d => {
            counts[d] += 1;
        });
        const total = digits.length || 1;
        const percents = counts.map(c => (c / total) * 100);
        const max = Math.max(...percents);
        const min = Math.min(...percents);
        return { counts, percents, max, min };
    }, [digits]);

    const lastDigit = digits.length ? digits[digits.length - 1] : null;
    const isLive = status === 'Live';

    return (
        <div style={{ padding: 16, maxWidth: 720, margin: '0 auto', fontFamily: 'inherit' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
                <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
                    Market
                    <select
                        value={symbol}
                        onChange={e => setSymbol(e.target.value)}
                        style={{ padding: 8, minWidth: 200 }}
                    >
                        {SYMBOLS.map(s => (
                            <option key={s.value} value={s.value}>
                                {s.label}
                            </option>
                        ))}
                    </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
                    Ticks
                    <select
                        value={tickCount}
                        onChange={e => setTickCount(Number(e.target.value))}
                        style={{ padding: 8 }}
                    >
                        {TICK_COUNTS.map(n => (
                            <option key={n} value={n}>
                                {n}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <div style={{ display: 'flex', gap: 24, alignItems: 'center', marginBottom: 20 }}>
                <div>
                    <div style={{ fontSize: 12, opacity: 0.7 }}>Latest price</div>
                    <div style={{ fontSize: 28, fontWeight: 700 }}>{latestPrice}</div>
                </div>
                <div>
                    <div style={{ fontSize: 12, opacity: 0.7 }}>Last digit</div>
                    <div style={{ fontSize: 28, fontWeight: 700 }}>{lastDigit ?? '-'}</div>
                </div>
                <div style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 600, color: isLive ? '#2e9e5b' : '#c97a00' }}>
                    {isLive ? '● Live' : status}
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 6, alignItems: 'end', height: 180 }}>
                {stats.percents.map((p, d) => {
                    const isMax = digits.length > 0 && p === stats.max;
                    const isMin = digits.length > 0 && p === stats.min;
                    const color = isMax ? '#2e9e5b' : isMin ? '#d64545' : '#3bbff7';
                    return (
                        <div key={d} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                            <div style={{ fontSize: 11, marginBottom: 4 }}>{p.toFixed(1)}%</div>
                            <div
                                style={{
                                    width: '100%',
                                    height: `${Math.max(2, p * 5)}px`,
                                    background: color,
                                    borderRadius: 4,
                                    outline: d === lastDigit ? '2px solid #333' : 'none',
                                }}
                            />
                            <div style={{ marginTop: 6, fontWeight: 700 }}>{d}</div>
                        </div>
                    );
                })}
            </div>

            <div style={{ marginTop: 16, fontSize: 12, opacity: 0.7 }}>
                Green = most frequent digit, red = least frequent, outlined = last digit. Based on the last{' '}
                {digits.length} ticks.
            </div>
        </div>
    );
}

export default AnalysisTool;

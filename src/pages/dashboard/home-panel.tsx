import React, { useEffect, useState } from 'react';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';
const MARKETS = ['10', '15', '25', '50', '75', '100'].map(v => [`1HZ${v}V`, `Volatility ${v} (1s) Index`]);
type Props = { onLoadBot: () => void; onFreeBots: () => void; onAnalysis: () => void };
type Stats = Record<string, { even: number; over: number; rise: number }>;

const card: React.CSSProperties = {
    background: 'var(--general-section-1)',
    color: 'var(--text-general)',
    borderRadius: 10,
    border: '1px solid var(--border-normal)',
    fontSize: 14,
};

const HomePanel = ({ onLoadBot, onFreeBots, onAnalysis }: Props) => {
    const [bots, setBots] = useState<{ id: string; name: string }[]>([]);
    const [query, setQuery] = useState('');
    const [stats, setStats] = useState<Stats>({});

    useEffect(() => {
        fetch('/bots/catalog.json')
            .then(r => r.json())
            .then(setBots)
            .catch(() => setBots([]));
        let ws: WebSocket;
        const refresh = () => {
            ws?.close();
            ws = new WebSocket(WS_URL);
            ws.onopen = () =>
                MARKETS.forEach(([sym]) =>
                    ws.send(JSON.stringify({ ticks_history: sym, count: 1000, end: 'latest', style: 'ticks' }))
                );
            ws.onmessage = e => {
                const d = JSON.parse(e.data);
                if (!d.history) return;
                const prices: number[] = d.history.prices.map(Number);
                const digits = prices.map(p => Number(p.toFixed(d.pip_size ?? 2).slice(-1)));
                const pct = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);
                const moves = prices.slice(1).filter((p, i) => p !== prices[i]);
                const rises = prices.slice(1).filter((p, i) => p > prices[i]).length;
                setStats(prev => ({
                    ...prev,
                    [d.echo_req.ticks_history]: {
                        even: pct(digits.filter(x => x % 2 === 0).length, digits.length),
                        over: pct(digits.filter(x => x > 4).length, digits.length),
                        rise: pct(rises, moves.length),
                    },
                }));
            };
        };
        refresh();
        const timer = setInterval(refresh, 30000);
        return () => {
            clearInterval(timer);
            ws?.close();
        };
    }, []);

    const matches = query ? bots.filter(b => b.name.toLowerCase().includes(query.toLowerCase())) : [];
    const actions = [
        ['📂 Load Bot', onLoadBot, '#0b4f7a'],
        ['🤖 Free Bots', onFreeBots, '#079669'],
        ['📊 Analysis Tool', onAnalysis, '#6d5ae0'],
    ] as const;

    return (
        <div style={{ width: '100%', maxWidth: 720, margin: '16px auto', padding: '0 12px', boxSizing: 'border-box' }}>
            <input
                aria-label='Search for a bot'
                placeholder='Search for a bot...'
                value={query}
                onChange={e => setQuery(e.target.value)}
                style={{ ...card, width: '100%', padding: 14, boxSizing: 'border-box' }}
            />
            {matches.map(b => (
                <button key={b.id} type='button' onClick={onFreeBots} style={{ ...card, width: '100%', padding: 10, textAlign: 'left' }}>
                    {b.name}
                </button>
            ))}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '16px 0' }}>
                {actions.map(([label, onClick, color]) => (
                    <button key={label} type='button' onClick={onClick} style={{ ...card, flex: '1 1 150px', padding: 18, fontWeight: 700, borderLeft: `4px solid ${color}`, cursor: 'pointer' }}>
                        {label}
                    </button>
                ))}
            </div>
            <h3 style={{ color: 'var(--text-general)', fontSize: 18, marginBottom: 4 }}>Live market stats</h3>
            <p style={{ color: 'var(--text-general)', fontSize: 14, marginBottom: 10 }}>
                Last 1,000 ticks. Past results do not predict the next tick.
            </p>
            <p role='note' style={{ ...card, padding: 10, marginBottom: 10 }}>
                <strong>Risk disclaimer:</strong> Trading derivatives is high risk and you can lose your money. Only trade
                what you can afford to lose.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                {MARKETS.map(([sym, name]) => {
                    const s = stats[sym];
                    const rows = s
                        ? [['Even', s.even], ['Odd', 100 - s.even], ['Over 4', s.over], ['Under 5', 100 - s.over], ['Rise', s.rise], ['Fall', 100 - s.rise]]
                        : [];
                    return (
                        <div key={sym} style={{ ...card, padding: 14 }}>
                            <strong>{name}</strong>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 10 }}>
                                {rows.map(([label, value]) => (
                                    <div key={label} style={{ background: 'var(--general-main-1)', borderRadius: 6, padding: 8, display: 'flex', justifyContent: 'space-between' }}>
                                        <span>{label}</span>
                                        <b>{Number(value).toFixed(1)}%</b>
                                    </div>
                                ))}
                            </div>
                            {!s && <div>Loading…</div>}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default HomePanel;

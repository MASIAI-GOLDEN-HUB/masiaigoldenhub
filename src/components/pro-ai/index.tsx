// @ts-nocheck
import React, { useEffect, useMemo, useState } from 'react';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';

interface ProStrategy {
    id: string;
    name: string;
    direction: 'OVER' | 'UNDER';
    barrier: number;
    waitCount: number;
    condition: 'AT_OR_BELOW' | 'AT_OR_ABOVE';
    subtitle: string;
}

const PRO_STRATEGIES: ProStrategy[] = [
    {
        id: 'over-1',
        name: 'Over 1 Pro',
        direction: 'OVER',
        barrier: 1,
        waitCount: 3,
        condition: 'AT_OR_BELOW',
        subtitle: 'Waits for 3 digits at or below 1',
    },
    {
        id: 'under-8',
        name: 'Under 8 Pro',
        direction: 'UNDER',
        barrier: 8,
        waitCount: 3,
        condition: 'AT_OR_ABOVE',
        subtitle: 'Waits for 3 digits at or above 8',
    },
    {
        id: 'over-2',
        name: 'Over 2 Pro',
        direction: 'OVER',
        barrier: 2,
        waitCount: 4,
        condition: 'AT_OR_BELOW',
        subtitle: 'Waits for 4 digits at or below 2',
    },
    {
        id: 'under-7',
        name: 'Under 7 Pro',
        direction: 'UNDER',
        barrier: 7,
        waitCount: 4,
        condition: 'AT_OR_ABOVE',
        subtitle: 'Waits for 4 digits at or above 7',
    },
    {
        id: 'over-3',
        name: 'Over 3 Pro',
        direction: 'OVER',
        barrier: 3,
        waitCount: 5,
        condition: 'AT_OR_BELOW',
        subtitle: 'Waits for 5 digits at or below 3',
    },
    {
        id: 'under-6',
        name: 'Under 6 Pro',
        direction: 'UNDER',
        barrier: 6,
        waitCount: 5,
        condition: 'AT_OR_ABOVE',
        subtitle: 'Waits for 5 digits at or above 6',
    },
];

const VOLATILITY_MARKETS = ['1HZ10V', '1HZ25V', '1HZ50V', '1HZ75V', '1HZ100V', 'R_75', 'R_100'];

function extractDigit(quote: number, pipSize: number): number {
    const str = quote.toFixed(pipSize);
    const d = Number(str[str.length - 1]);
    return Number.isNaN(d) ? 0 : d;
}

const ProAI: React.FC = () => {
    const [selectedStrategy, setSelectedStrategy] = useState<ProStrategy>(PRO_STRATEGIES[0]);
    const [activeModalStrategy, setActiveModalStrategy] = useState<ProStrategy | null>(null);
    const [executionMode, setExecutionMode] = useState<'FAST' | 'SAFE'>('FAST');
    const [stake, setStake] = useState<number>(1);
    const [martingale, setMartingale] = useState<number>(2.1);
    const [recentDigitsByMarket, setRecentDigitsByMarket] = useState<Record<string, number[]>>({});

    useEffect(() => {
        let mounted = true;
        const ws = new WebSocket(WS_URL);
        const buffers: Record<string, number[]> = {};
        VOLATILITY_MARKETS.forEach(sym => {
            buffers[sym] = [];
        });

        ws.onopen = () => {
            if (!mounted) return;
            VOLATILITY_MARKETS.forEach(sym => {
                ws.send(
                    JSON.stringify({
                        ticks_history: sym,
                        end: 'latest',
                        count: 30,
                        style: 'ticks',
                        subscribe: 1,
                    })
                );
            });
        };

        ws.onmessage = event => {
            if (!mounted) return;
            try {
                const data = JSON.parse(event.data);
                if (data.msg_type === 'history' && data.echo_req?.ticks_history && Array.isArray(data.history?.prices)) {
                    const sym = data.echo_req.ticks_history;
                    const pip = typeof data.pip_size === 'number' ? data.pip_size : 2;
                    if (buffers[sym]) {
                        buffers[sym] = data.history.prices.map((p: number | string) => extractDigit(Number(p), pip));
                        setRecentDigitsByMarket(prev => ({ ...prev, [sym]: buffers[sym] }));
                    }
                }
                if (data.msg_type === 'tick' && data.tick?.symbol && data.tick?.quote !== undefined) {
                    const sym = data.tick.symbol;
                    const pip = typeof data.tick.pip_size === 'number' ? data.tick.pip_size : 2;
                    if (buffers[sym]) {
                        buffers[sym] = [...buffers[sym].slice(-29), extractDigit(Number(data.tick.quote), pip)];
                        setRecentDigitsByMarket(prev => ({ ...prev, [sym]: buffers[sym] }));
                    }
                }
            } catch {
                // ignore malformed frames
            }
        };

        return () => {
            mounted = false;
            ws.close();
        };
    }, []);

    const matchedMarkets = useMemo(() => {
        const strat = activeModalStrategy || selectedStrategy;
        return VOLATILITY_MARKETS.map(sym => {
            const digits = recentDigitsByMarket[sym] || [];
            let matchedStreak = 0;
            for (let i = digits.length - 1; i >= 0; i--) {
                const d = digits[i];
                const hits = strat.condition === 'AT_OR_BELOW' ? d <= strat.barrier : d >= strat.barrier;
                if (hits) matchedStreak += 1;
                else break;
            }
            return {
                symbol: sym,
                matchedStreak,
                ready: matchedStreak >= strat.waitCount,
                lastDigit: digits.length ? digits[digits.length - 1] : null,
            };
        });
    }, [recentDigitsByMarket, activeModalStrategy, selectedStrategy]);

    return (
        <div
            style={{
                backgroundColor: '#070f26',
                color: '#f8fafc',
                padding: '20px',
                borderRadius: '12px',
                minHeight: '560px',
                fontFamily: 'Inter, system-ui, sans-serif',
            }}
        >
            <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', color: '#38bdf8', marginBottom: '4px' }}>
                AUTOMATED DIGIT ENTRIES
            </div>
            <h2 style={{ margin: '0 0 6px 0', fontSize: '26px', fontWeight: 800, color: '#ffffff' }}>Pro AI</h2>
            <p style={{ margin: '0 0 18px 0', fontSize: '13px', color: '#94a3b8' }}>
                Select a strategy, configure the scan, and let it watch every matching volatility market.
            </p>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '14px',
                    marginBottom: '18px',
                }}
            >
                {PRO_STRATEGIES.map(strat => {
                    const isSelected = selectedStrategy.id === strat.id;
                    return (
                        <div
                            key={strat.id}
                            onClick={() => setSelectedStrategy(strat)}
                            style={{
                                background: 'linear-gradient(145deg, #0d1d45 0%, #091430 100%)',
                                border: isSelected ? '1px solid #38bdf8' : '1px solid rgba(56, 189, 248, 0.22)',
                                borderRadius: '12px',
                                padding: '16px',
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                minHeight: '125px',
                            }}
                        >
                            <div>
                                <div style={{ fontSize: '16px', fontWeight: 800, color: '#ffffff', marginBottom: '6px' }}>
                                    {strat.name}
                                </div>
                                <div style={{ fontSize: '12px', color: '#cbd5e1' }}>{strat.subtitle}</div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '14px' }}>
                                <button
                                    type='button'
                                    onClick={e => {
                                        e.stopPropagation();
                                        setSelectedStrategy(strat);
                                        setActiveModalStrategy(strat);
                                    }}
                                    style={{
                                        background: 'none',
                                        border: 'none',
                                        color: '#60a5fa',
                                        fontWeight: 800,
                                        fontSize: '11px',
                                        letterSpacing: '0.06em',
                                        cursor: 'pointer',
                                    }}
                                >
                                    OPEN
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>

            {activeModalStrategy && (
                <div
                    style={{
                        backgroundColor: '#0e1f4a',
                        border: '1px solid #38bdf8',
                        borderRadius: '12px',
                        padding: '16px',
                        marginBottom: '16px',
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                        <div>
                            <strong style={{ color: '#fbbf24', fontSize: '15px' }}>{activeModalStrategy.name}</strong>{' '}
                            <span style={{ fontSize: '12px', color: '#cbd5e1' }}>
                                ({activeModalStrategy.subtitle} • Stake ${stake} • Martingale {martingale}x)
                            </span>
                        </div>
                        <button
                            type='button'
                            onClick={() => setActiveModalStrategy(null)}
                            style={{
                                backgroundColor: '#1e293b',
                                color: '#f8fafc',
                                border: '1px solid #475569',
                                borderRadius: '6px',
                                padding: '4px 10px',
                                cursor: 'pointer',
                                fontSize: '12px',
                            }}
                        >
                            Close
                        </button>
                    </div>

                    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '12px', fontSize: '12px' }}>
                        <label>
                            Stake ($):{' '}
                            <input
                                type='number'
                                min={0.35}
                                step={0.5}
                                value={stake}
                                onChange={e => setStake(Math.max(0.35, Number(e.target.value) || 1))}
                                style={{ width: '75px', padding: '4px 8px', borderRadius: '6px', backgroundColor: '#070f26', color: '#fff', border: '1px solid #334155' }}
                            />
                        </label>
                        <label>
                            Martingale:{' '}
                            <input
                                type='number'
                                min={1}
                                step={0.1}
                                value={martingale}
                                onChange={e => setMartingale(Math.max(1, Number(e.target.value) || 2.1))}
                                style={{ width: '75px', padding: '4px 8px', borderRadius: '6px', backgroundColor: '#070f26', color: '#fff', border: '1px solid #334155' }}
                            />
                        </label>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {matchedMarkets.map(m => (
                            <div
                                key={m.symbol}
                                style={{
                                    padding: '8px 10px',
                                    borderRadius: '8px',
                                    backgroundColor: m.ready ? 'rgba(22, 163, 74, 0.22)' : '#070f26',
                                    border: m.ready ? '1px solid #22c55e' : '1px solid #1e293b',
                                    fontSize: '12px',
                                }}
                            >
                                <strong>{m.symbol}</strong>: {m.matchedStreak}/{activeModalStrategy.waitCount} (Last:{' '}
                                {m.lastDigit ?? '-'}) {m.ready ? '• READY' : ''}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    backgroundColor: '#0b1736',
                    border: '1px solid rgba(148, 163, 184, 0.2)',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    fontSize: '12px',
                }}
            >
                <div>
                    Selected: <strong style={{ color: '#fbbf24' }}>{selectedStrategy.name}</strong> • Execution:{' '}
                    <strong style={{ color: '#38bdf8' }}>{executionMode}</strong>
                </div>
                <button
                    type='button'
                    onClick={() => setExecutionMode(m => (m === 'FAST' ? 'SAFE' : 'FAST'))}
                    style={{
                        padding: '5px 12px',
                        borderRadius: '999px',
                        border: '1px solid #38bdf8',
                        backgroundColor: '#0f295c',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '11px',
                        cursor: 'pointer',
                    }}
                >
                    Execution: {executionMode}
                </button>
            </div>
        </div>
    );
};

export default ProAI;

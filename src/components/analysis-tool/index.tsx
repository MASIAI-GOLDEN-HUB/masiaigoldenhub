import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type SubTab = 'Digits' | 'Signals' | 'Analysis Tool' | 'SL Tools' | 'All Analysis' | 'Tick Analyser';

interface TickSample {
    quote: number;
    lastDigit: number;
    epoch: number;
}

const MARKETS: { label: string; symbol: string; decimals: number }[] = [
    { label: 'Volatility 10 (1s) Index', symbol: '1HZ10V', decimals: 2 },
    { label: 'Volatility 25 (1s) Index', symbol: '1HZ25V', decimals: 2 },
    { label: 'Volatility 50 (1s) Index', symbol: '1HZ50V', decimals: 2 },
    { label: 'Volatility 75 (1s) Index', symbol: '1HZ75V', decimals: 2 },
    { label: 'Volatility 100 (1s) Index', symbol: '1HZ100V', decimals: 2 },
    { label: 'Volatility 10 Index', symbol: 'R_10', decimals: 2 },
    { label: 'Volatility 25 Index', symbol: 'R_25', decimals: 2 },
    { label: 'Volatility 50 Index', symbol: 'R_50', decimals: 2 },
    { label: 'Volatility 75 Index', symbol: 'R_75', decimals: 2 },
    { label: 'Volatility 100 Index', symbol: 'R_100', decimals: 2 },
];

const SUB_TABS: SubTab[] = [
    'Digits',
    'Signals',
    'Analysis Tool',
    'SL Tools',
    'All Analysis',
    'Tick Analyser',
];

const APP_IDS = ['355hPiJB7yMmMeHiOQNdB', '1089'];

const extractLastDigit = (quote: number, decimals: number): number => {
    const fixed = Number(quote).toFixed(decimals);
    const digitsOnly = fixed.replace(/\D/g, '');
    return Number(digitsOnly.slice(-1) || 0);
};

const getAppIdList = (): string[] => {
    const list: string[] = [];
    try {
        const win = window as unknown as Record<string, unknown>;
        const env = (import.meta as unknown as { env?: Record<string, string> })?.env;
        const procEnv = typeof process !== 'undefined' ? process.env : undefined;
        const sources = [
            procEnv?.NEXT_PUBLIC_DERIV_APP_ID,
            env?.NEXT_PUBLIC_DERIV_APP_ID,
            env?.VITE_DERIV_APP_ID,
            win.__DERIV_APP_ID__,
            win.app_id,
            new URLSearchParams(window.location.search).get('app_id'),
            localStorage.getItem('config.app_id'),
            localStorage.getItem('app_id'),
            localStorage.getItem('deriv_app_id'),
            ...APP_IDS,
        ];
        for (const s of sources) {
            if (typeof s === 'string' && s.trim().length > 0 && !list.includes(s.trim())) {
                list.push(s.trim());
            }
        }
    } catch {
        return APP_IDS;
    }
    return list.length > 0 ? list : APP_IDS;
};

interface AnalysisToolProps {
    onSendToBulkTrader?: (setup: {
        symbol: string;
        barrierDigit: number;
        tradeType: 'Even/Odd' | 'Over/Under' | 'Matches/Differs';
    }) => void;
}

const AnalysisTool: React.FC<AnalysisToolProps> = ({ onSendToBulkTrader }) => {
    const [activeSubTab, setActiveSubTab] = useState<SubTab>('Digits');
    const [symbol, setSymbol] = useState<string>('1HZ10V');
    const [ticksWindow, setTicksWindow] = useState<number>(1000);
    const [barrier, setBarrier] = useState<number>(4);
    const [fastMode, setFastMode] = useState<boolean>(true);
    const [isMonitoring, setIsMonitoring] = useState<boolean>(true);
    const [showDisclaimer, setShowDisclaimer] = useState<boolean>(false);
    const [streamNonce, setStreamNonce] = useState<number>(0);

    const [ticks, setTicks] = useState<TickSample[]>([]);
    const [feedStatus, setFeedStatus] = useState<string>('Connecting to Deriv live ticks...');

    const wsRef = useRef<WebSocket | null>(null);

    const market = useMemo(
        () => MARKETS.find(m => m.symbol === symbol) || MARKETS[0],
        [symbol]
    );

    const restartFeed = useCallback(() => {
        setStreamNonce(n => n + 1);
    }, []);

    useEffect(() => {
        document.documentElement.style.overflowY = 'auto';
        document.body.style.overflowY = 'auto';
    }, []);

    useEffect(() => {
        if (!isMonitoring) return;

        let disposed = false;
        let pingTimer: ReturnType<typeof setInterval> | null = null;
        let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
        let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

        const candidates = getAppIdList();
        const count = Math.max(50, Math.min(5000, Number(ticksWindow) || 1000));

        const connectWithIndex = (idx: number) => {
            if (disposed) return;
            const appId = candidates[idx] || '1089';
            setFeedStatus(`Connecting (${market.label}, app_id ${appId})...`);

            const ws = new WebSocket(`wss://ws.derivws.com/websockets/v3?app_id=${appId}`);
            wsRef.current = ws;

            timeoutTimer = setTimeout(() => {
                if (!disposed && ws.readyState === WebSocket.CONNECTING) {
                    ws.close();
                    if (idx + 1 < candidates.length) {
                        connectWithIndex(idx + 1);
                    }
                }
            }, 3500);

            ws.onopen = () => {
                if (timeoutTimer) {
                    clearTimeout(timeoutTimer);
                    timeoutTimer = null;
                }
                if (disposed) {
                    ws.close();
                    return;
                }
                setFeedStatus(`Live (${market.label})`);
                ws.send(
                    JSON.stringify({
                        ticks_history: symbol,
                        adjust_start_time: 1,
                        count,
                        end: 'latest',
                        style: 'ticks',
                        subscribe: 1,
                    })
                );

                pingTimer = setInterval(() => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ ping: 1 }));
                    }
                }, 25000);
            };

            ws.onmessage = event => {
                if (disposed) return;
                try {
                    const data = JSON.parse(event.data);
                    if (data.error) {
                        setFeedStatus(`Notice: ${data.error.message || data.error.code}`);
                        if (idx + 1 < candidates.length) {
                            ws.close();
                            connectWithIndex(idx + 1);
                        }
                        return;
                    }
                    if (data.msg_type === 'history' && data.history?.prices && data.history?.times) {
                        const loaded: TickSample[] = data.history.prices.map((p: number, i: number) => ({
                            quote: Number(p),
                            lastDigit: extractLastDigit(Number(p), market.decimals),
                            epoch: Number(data.history.times[i] || Date.now() / 1000),
                        }));
                        setTicks(loaded.slice(-count));
                        setFeedStatus(`Live (${Math.min(loaded.length, count)}/${count} ticks) • ${market.label}`);
                    } else if (data.msg_type === 'tick' && data.tick) {
                        const quote = Number(data.tick.quote);
                        if (!Number.isNaN(quote)) {
                            const nextSample: TickSample = {
                                quote,
                                lastDigit: extractLastDigit(quote, market.decimals),
                                epoch: Number(data.tick.epoch || Date.now() / 1000),
                            };
                            setTicks(prev => [...prev.slice(-(count - 1)), nextSample]);
                            setFeedStatus(`Live (${count} window) • ${market.label}`);
                        }
                    }
                } catch {
                    // Ignore non-JSON frames
                }
            };

            ws.onerror = () => {
                if (timeoutTimer) {
                    clearTimeout(timeoutTimer);
                    timeoutTimer = null;
                }
                if (!disposed && idx + 1 < candidates.length) {
                    connectWithIndex(idx + 1);
                }
            };

            ws.onclose = () => {
                if (pingTimer) {
                    clearInterval(pingTimer);
                    pingTimer = null;
                }
                if (!disposed && isMonitoring) {
                    setFeedStatus('Reconnecting stream...');
                    reconnectTimer = setTimeout(() => connectWithIndex(idx), 2000);
                }
            };
        };

        connectWithIndex(0);

        return () => {
            disposed = true;
            if (pingTimer) clearInterval(pingTimer);
            if (timeoutTimer) clearTimeout(timeoutTimer);
            if (reconnectTimer) clearTimeout(reconnectTimer);
            if (
                wsRef.current &&
                (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)
            ) {
                wsRef.current.close();
            }
        };
    }, [symbol, ticksWindow, market.decimals, market.label, isMonitoring, streamNonce]);

    const analysis = useMemo(() => {
        const counts = Array.from({ length: 10 }, () => 0);
        let even = 0;
        let over = 0;

        for (const t of ticks) {
            counts[t.lastDigit] += 1;
            if (t.lastDigit % 2 === 0) even += 1;
            if (t.lastDigit > barrier) over += 1;
        }

        const total = ticks.length;
        const digits = counts.map((count, digit) => ({
            digit,
            count,
            pct: total > 0 ? (count / total) * 100 : 0,
        }));

        const ranked = [...digits].sort((a, b) => b.count - a.count);
        const highest = ranked[0] || null;
        const lowest = ranked[ranked.length - 1] || null;

        const evenPct = total > 0 ? ((even / total) * 100).toFixed(1) : '0.0';
        const oddPct = total > 0 ? (((total - even) / total) * 100).toFixed(1) : '0.0';
        const overPct = total > 0 ? ((over / total) * 100).toFixed(1) : '0.0';
        const underPct = total > 0 ? (((total - over) / total) * 100).toFixed(1) : '0.0';

        let streakChar: 'E' | 'O' | null = null;
        let streakCount = 0;
        for (let i = ticks.length - 1; i >= 0; i--) {
            const c: 'E' | 'O' = ticks[i].lastDigit % 2 === 0 ? 'E' : 'O';
            if (streakChar === null) {
                streakChar = c;
                streakCount = 1;
            } else if (streakChar === c) {
                streakCount += 1;
            } else {
                break;
            }
        }

        return {
            total,
            digits,
            highest,
            lowest,
            evenPct,
            oddPct,
            overPct,
            underPct,
            streakChar,
            streakCount,
            recentTicks: ticks.slice(-15).reverse(),
        };
    }, [ticks, barrier]);

    const latest = ticks[ticks.length - 1] || null;
    const targetCount = Math.max(50, Math.min(5000, Number(ticksWindow) || 1000));

    const getDigitColor = (digit: number): string => {
        if (analysis.highest?.digit === digit && analysis.total > 0) return '#16a34a';
        if (analysis.lowest?.digit === digit && analysis.total > 0) return '#ef4444';
        return '#0284c7';
    };

    return (
        <div style={{ width: '100%', padding: '14px 16px 120px', boxSizing: 'border-box' }}>
            <section
                aria-label='Analysis Tool'
                style={{
                    maxWidth: '1160px',
                    margin: '0 auto',
                    padding: '18px',
                    borderRadius: '14px',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 6px 20px rgba(15, 23, 42, 0.08)',
                }}
            >
                {/* Sub-navigation bar */}
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        paddingBottom: '12px',
                        marginBottom: '16px',
                        borderBottom: '1px solid #e2e8f0',
                    }}
                >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        {SUB_TABS.map(tab => {
                            const active = activeSubTab === tab;
                            return (
                                <button
                                    key={tab}
                                    type='button'
                                    onClick={() => setActiveSubTab(tab)}
                                    style={{
                                        padding: '7px 14px',
                                        borderRadius: '8px',
                                        border: active ? 'none' : '1px solid #cbd5e1',
                                        backgroundColor: active ? '#0284c7' : '#f8fafc',
                                        color: active ? '#ffffff' : '#334155',
                                        fontWeight: 700,
                                        fontSize: '12px',
                                        cursor: 'pointer',
                                    }}
                                >
                                    {tab}
                                </button>
                            );
                        })}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#475569' }}>
                        <span>{feedStatus}</span>
                        <button
                            type='button'
                            onClick={restartFeed}
                            style={{
                                padding: '5px 10px',
                                borderRadius: '6px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#f8fafc',
                                color: '#0284c7',
                                fontWeight: 700,
                                fontSize: '11px',
                                cursor: 'pointer',
                            }}
                        >
                            Reconnect
                        </button>
                    </div>
                </div>

                {/* Market Dropdown */}
                <div style={{ marginBottom: '16px' }}>
                    <select
                        value={symbol}
                        onChange={e => setSymbol(e.target.value)}
                        style={{
                            width: '100%',
                            padding: '11px 14px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            backgroundColor: '#f8fafc',
                            color: '#0f172a',
                            fontSize: '14px',
                            fontWeight: 700,
                        }}
                    >
                        {MARKETS.map(m => (
                            <option key={m.symbol} value={m.symbol}>
                                {m.label}
                            </option>
                        ))}
                    </select>
                </div>

                {/* Price Readout (Left) & Active Digit (Right) */}
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '14px 18px',
                        borderRadius: '10px',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        marginBottom: '16px',
                    }}
                >
                    <div style={{ fontSize: '28px', fontWeight: 800, color: '#0f172a' }}>
                        {latest ? latest.quote.toFixed(market.decimals) : '---.--'}
                    </div>
                    <div style={{ fontSize: '32px', fontWeight: 900, color: '#0284c7' }}>
                        {latest ? latest.lastDigit : '-'}
                    </div>
                </div>

                {/* Ticks Window Row */}
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '12px',
                        marginBottom: '18px',
                    }}
                >
                    <label style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>
                        Ticks window:
                    </label>
                    <input
                        type='number'
                        min={50}
                        max={5000}
                        value={ticksWindow}
                        onChange={e => setTicksWindow(Number(e.target.value) || 1000)}
                        style={{
                            width: '120px',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            fontSize: '14px',
                            fontWeight: 700,
                            textAlign: 'center',
                        }}
                    />
                    <span style={{ fontSize: '12px', color: '#64748b' }}>(50–5000)</span>
                </div>

                {/* Digit Distribution Circles (0 - 9) with Pointer */}
                <div style={{ marginBottom: '20px' }}>
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: '10px',
                            fontSize: '13px',
                            fontWeight: 700,
                        }}
                    >
                        <span>Last {targetCount} ticks digit distribution</span>
                        <span style={{ color: '#64748b' }}>
                            {analysis.total}/{targetCount}
                        </span>
                    </div>

                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(10, minmax(56px, 1fr))',
                            gap: '8px',
                            overflowX: 'auto',
                            paddingBottom: '6px',
                        }}
                    >
                        {analysis.digits.map(item => {
                            const isCurrent = latest?.lastDigit === item.digit;
                            const bg = getDigitColor(item.digit);

                            return (
                                <div
                                    key={item.digit}
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                    }}
                                >
                                    <div
                                        style={{
                                            height: '14px',
                                            fontSize: '11px',
                                            lineHeight: '14px',
                                            color: isCurrent ? '#0f172a' : 'transparent',
                                            fontWeight: 900,
                                        }}
                                    >
                                        ▼
                                    </div>
                                    <div
                                        style={{
                                            width: '48px',
                                            height: '48px',
                                            borderRadius: '50%',
                                            backgroundColor: bg,
                                            color: '#ffffff',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            fontSize: '16px',
                                            fontWeight: 800,
                                            boxShadow: isCurrent ? '0 0 0 3px #0f172a' : 'none',
                                        }}
                                    >
                                        {item.digit}
                                    </div>
                                    <div
                                        style={{
                                            marginTop: '6px',
                                            padding: '2px 6px',
                                            borderRadius: '6px',
                                            fontSize: '11px',
                                            fontWeight: 700,
                                            backgroundColor: isCurrent ? '#fef08a' : '#f1f5f9',
                                            color: '#0f172a',
                                        }}
                                    >
                                        {item.pct.toFixed(1)}%
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Mode-Specific Analytical Panels */}
                {activeSubTab === 'Signals' && (
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                            gap: '12px',
                            marginBottom: '18px',
                        }}
                    >
                        <div style={{ padding: '14px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>EVEN / ODD SIGNAL</div>
                            <div style={{ fontSize: '16px', fontWeight: 800, marginTop: '4px' }}>
                                Even {analysis.evenPct}% • Odd {analysis.oddPct}%
                            </div>
                            <div style={{ fontSize: '12px', color: '#475569', marginTop: '4px' }}>
                                Active Streak: {analysis.streakChar ? `${analysis.streakCount}x ${analysis.streakChar === 'E' ? 'Even' : 'Odd'}` : 'None'}
                            </div>
                        </div>

                        <div style={{ padding: '14px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>OVER / UNDER BARRIER</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                                <span style={{ fontSize: '12px', fontWeight: 700 }}>Barrier:</span>
                                <select
                                    value={barrier}
                                    onChange={e => setBarrier(Number(e.target.value))}
                                    style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700 }}
                                >
                                    {Array.from({ length: 10 }, (_, d) => (
                                        <option key={d} value={d}>
                                            {d}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '6px' }}>
                                Over {barrier}: {analysis.overPct}% • Under/Equal {barrier}: {analysis.underPct}%
                            </div>
                        </div>

                        <div style={{ padding: '14px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>EXTREME DIGITS</div>
                            <div style={{ fontSize: '14px', fontWeight: 800, color: '#16a34a', marginTop: '6px' }}>
                                Highest: {analysis.highest ? `${analysis.highest.digit} (${analysis.highest.pct.toFixed(1)}%)` : '-'}
                            </div>
                            <div style={{ fontSize: '14px', fontWeight: 800, color: '#ef4444', marginTop: '4px' }}>
                                Lowest: {analysis.lowest ? `${analysis.lowest.digit} (${analysis.lowest.pct.toFixed(1)}%)` : '-'}
                            </div>
                        </div>
                    </div>
                )}

                {(activeSubTab === 'Analysis Tool' || activeSubTab === 'All Analysis' || activeSubTab === 'SL Tools') && (
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                            gap: '12px',
                            marginBottom: '18px',
                        }}
                    >
                        <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>EVEN / ODD RATIO</div>
                            <div style={{ fontSize: '16px', fontWeight: 800, marginTop: '4px' }}>
                                {analysis.evenPct}% / {analysis.oddPct}%
                            </div>
                        </div>
                        <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>OVER / UNDER ({barrier})</div>
                            <div style={{ fontSize: '16px', fontWeight: 800, marginTop: '4px' }}>
                                {analysis.overPct}% / {analysis.underPct}%
                            </div>
                        </div>
                        <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>LEAST FREQUENT DIGIT</div>
                            <div style={{ fontSize: '16px', fontWeight: 800, color: '#ef4444', marginTop: '4px' }}>
                                {analysis.lowest ? `${analysis.lowest.digit} (${analysis.lowest.pct.toFixed(1)}%)` : '-'}
                            </div>
                        </div>
                    </div>
                )}

                {activeSubTab === 'Tick Analyser' && (
                    <div
                        style={{
                            padding: '12px',
                            borderRadius: '10px',
                            backgroundColor: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            marginBottom: '18px',
                        }}
                    >
                        <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
                            Recent Ticks ({market.symbol})
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                            {analysis.recentTicks.map((t, idx) => (
                                <span
                                    key={`${t.epoch}-${idx}`}
                                    style={{
                                        padding: '5px 9px',
                                        borderRadius: '6px',
                                        backgroundColor: '#ffffff',
                                        border: '1px solid #cbd5e1',
                                        fontSize: '12px',
                                        fontWeight: 700,
                                    }}
                                >
                                    {t.quote.toFixed(market.decimals)} → <strong>{t.lastDigit}</strong>
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                {/* Bottom Bar: Risk Disclaimer, Run, Execution */}
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        padding: '12px 14px',
                        borderRadius: '10px',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                    }}
                >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
                        <button
                            type='button'
                            onClick={() => setShowDisclaimer(s => !s)}
                            style={{
                                padding: '8px 14px',
                                borderRadius: '8px',
                                border: 'none',
                                backgroundColor: '#facc15',
                                color: '#0f172a',
                                fontWeight: 800,
                                fontSize: '12px',
                                cursor: 'pointer',
                            }}
                        >
                            Risk Disclaimer
                        </button>

                        <button
                            type='button'
                            onClick={() => setIsMonitoring(m => !m)}
                            style={{
                                padding: '8px 20px',
                                borderRadius: '8px',
                                border: 'none',
                                backgroundColor: isMonitoring ? '#0d9488' : '#0284c7',
                                color: '#ffffff',
                                fontWeight: 800,
                                fontSize: '12px',
                                cursor: 'pointer',
                            }}
                        >
                            {isMonitoring ? 'Running' : 'Run'}
                        </button>

                        {onSendToBulkTrader && (
                            <button
                                type='button'
                                onClick={() =>
                                    onSendToBulkTrader({
                                        symbol,
                                        barrierDigit: analysis.lowest ? analysis.lowest.digit : barrier,
                                        tradeType: 'Matches/Differs',
                                    })
                                }
                                style={{
                                    padding: '8px 14px',
                                    borderRadius: '8px',
                                    border: '1px solid #0284c7',
                                    backgroundColor: '#ffffff',
                                    color: '#0284c7',
                                    fontWeight: 700,
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                }}
                            >
                                Use in Bulk Trader
                            </button>
                        )}
                    </div>

                    <label
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            fontSize: '12px',
                            fontWeight: 700,
                            color: '#334155',
                            cursor: 'pointer',
                        }}
                    >
                        <span>Execution {fastMode ? 'FAST' : 'NORMAL'}</span>
                        <input
                            type='checkbox'
                            checked={fastMode}
                            onChange={e => setFastMode(e.target.checked)}
                        />
                    </label>
                </div>

                {showDisclaimer && (
                    <div
                        style={{
                            marginTop: '12px',
                            padding: '10px 14px',
                            borderRadius: '8px',
                            backgroundColor: '#fef9c3',
                            border: '1px solid #fde047',
                            fontSize: '12px',
                            color: '#713f12',
                        }}
                    >
                        Digit statistics reflect historical tick samples and do not guarantee future contract outcomes. Test strategies on a demo account first.
                    </div>
                )}
            </section>
        </div>
    );
};

export default AnalysisTool;

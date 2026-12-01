import { useEffect, useMemo, useRef, useState } from 'react';

const WS_URL = 'wss://ws.derivws.com/websockets/v3?app_id=1089';

const NAV_ITEMS = [
    'Dashboard',
    'Bot Builder',
    'Trading Bots',
    'Bulk Trader',
    'Pro AI',
    'Dual Edge',
    'Analysis Tool',
    'Copy Trading',
    'Charts',
    'Risk Calculator',
    'Manual Trader',
    'TradingView',
] as const;

type NavTab = (typeof NAV_ITEMS)[number];

const extractLastDigit = (quote: unknown): number => {
    const str = String(quote ?? '').trim();
    if (!str) return 0;
    const match = str.match(/(\d)(?!.*\d)/);
    const digit = match ? Number(match[1]) : 0;
    return Number.isNaN(digit) ? 0 : digit;
};

const LiveDigitAnalyzer = () => {
    const [activeNav, setActiveNav] = useState<NavTab>('Analysis Tool');
    const [symbol, setSymbol] = useState('R_100');
    const [windowSize, setWindowSize] = useState(100);
    const [windowInput, setWindowInput] = useState('100');
    const [digits, setDigits] = useState<number[]>([]);
    const [lastQuote, setLastQuote] = useState<string>('Connecting...');
    const [wsStatus, setWsStatus] = useState<'Connecting' | 'Live' | 'Reconnecting'>('Connecting');
    const [socketNote, setSocketNote] = useState<string>('Requesting ticks_history...');
    const [subTab, setSubTab] = useState<
        'Digits' | 'Signals' | 'Analysis Tool' | 'SL Tools' | 'All Analysis' | 'Tick Analyser'
    >('Analysis Tool');
    const [executionMode, setExecutionMode] = useState<'FAST' | 'SAFE'>('FAST');

    const [stake, setStake] = useState('10');
    const [multiplier, setMultiplier] = useState('2');
    const [maxSteps, setMaxSteps] = useState('5');

    const wsRef = useRef<WebSocket | null>(null);

    useEffect(() => {
        const styleEl = document.createElement('style');
        styleEl.setAttribute('data-mgh-single-page', 'true');
        styleEl.textContent = `
            .dashboard__wrapper,
            .bot-builder__wrapper,
            .db-main__container > :not([data-mgh-root="true"]) {
                display: none !important;
            }
        `;
        document.head.appendChild(styleEl);
        return () => {
            styleEl.remove();
        };
    }, []);

    useEffect(() => {
        let isUnmounted = false;
        let reconnectTimer: number | undefined;

        setDigits([]);
        setLastQuote('Connecting...');
        setWsStatus('Connecting');
        setSocketNote(`Opening WebSocket for ${symbol}...`);

        const connect = () => {
            if (isUnmounted) return;
            const ws = new WebSocket(WS_URL);
            wsRef.current = ws;

            ws.onopen = () => {
                if (isUnmounted) return;
                setWsStatus('Live');
                setSocketNote(`Connected. Subscribing to ${symbol} (${windowSize} ticks)...`);
                const count = Math.min(Math.max(windowSize, 50), 5000);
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
            };

            ws.onmessage = event => {
                if (isUnmounted) return;
                try {
                    const data = JSON.parse(event.data);

                    if (data?.error?.message) {
                        setSocketNote(`Deriv API error: ${data.error.message}`);
                        return;
                    }

                    if (Array.isArray(data?.history?.prices) && data.history.prices.length > 0) {
                        const prices: unknown[] = data.history.prices;
                        const mapped = prices.map(p => extractLastDigit(p));
                        const sliced = mapped.slice(-windowSize);
                        setDigits(sliced);
                        setLastQuote(String(prices[prices.length - 1]));
                        setWsStatus('Live');
                        setSocketNote(`Loaded ${sliced.length} historical ticks + live stream`);
                    }

                    if (data?.tick?.quote !== undefined) {
                        const rawQuote = String(data.tick.quote);
                        const d = extractLastDigit(rawQuote);
                        setLastQuote(rawQuote);
                        setWsStatus('Live');
                        setDigits(prev => {
                            const next = [...prev, d].slice(-windowSize);
                            setSocketNote(`Streaming live ticks (${next.length}/${windowSize}) • Last digit: ${d}`);
                            return next;
                        });
                    }
                } catch {
                    setSocketNote('Received non-JSON frame');
                }
            };

            ws.onerror = () => {
                if (!isUnmounted) {
                    setWsStatus('Reconnecting');
                    setSocketNote('WebSocket error — check connection or ad-blocker/extension');
                }
            };

            ws.onclose = evt => {
                if (isUnmounted) return;
                setWsStatus('Reconnecting');
                setSocketNote(`Socket closed (code ${evt.code}). Reconnecting...`);
                reconnectTimer = window.setTimeout(connect, 2000);
            };
        };

        connect();

        return () => {
            isUnmounted = true;
            if (reconnectTimer) window.clearTimeout(reconnectTimer);
            wsRef.current?.close();
        };
    }, [symbol, windowSize]);

    const applyWindowSize = (raw: string) => {
        setWindowInput(raw);
        const parsed = Number(raw);
        if (!Number.isNaN(parsed) && parsed >= 50 && parsed <= 5000) {
            setWindowSize(Math.floor(parsed));
        }
    };

    const stats = useMemo(() => {
        const counts = Array.from({ length: 10 }, (_, d) => digits.filter(x => x === d).length);
        const total = digits.length;
        const maxCount = Math.max(...counts, 0);
        const minCount = total > 0 ? Math.min(...counts) : 0;
        const currentDigit = total > 0 ? digits[total - 1] : null;
        const evenCount = digits.filter(d => d % 2 === 0).length;
        const oddCount = total - evenCount;
        const over4Count = digits.filter(d => d > 4).length;
        const under5Count = digits.filter(d => d < 5).length;

        return {
            counts,
            total,
            maxCount,
            minCount,
            currentDigit,
            evenPct: total ? ((evenCount / total) * 100).toFixed(1) : '0.0',
            oddPct: total ? ((oddCount / total) * 100).toFixed(1) : '0.0',
            over4Pct: total ? ((over4Count / total) * 100).toFixed(1) : '0.0',
            under5Pct: total ? ((under5Count / total) * 100).toFixed(1) : '0.0',
        };
    }, [digits]);

    const martingaleProjection = useMemo(() => {
        const base = Math.max(Number(stake) || 0, 0);
        const mult = Math.max(Number(multiplier) || 1, 1);
        const steps = Math.min(Math.max(Number(maxSteps) || 1, 1), 12);
        const rows: { step: number; nextStake: number; totalRisk: number }[] = [];
        let cumulative = 0;
        for (let i = 1; i <= steps; i += 1) {
            const nextStake = base * Math.pow(mult, i - 1);
            cumulative += nextStake;
            rows.push({ step: i, nextStake, totalRisk: cumulative });
        }
        return rows;
    }, [stake, multiplier, maxSteps]);

    const getCircleStyle = (digit: number, count: number) => {
        const isCurrent = stats.currentDigit === digit;
        const isMost = stats.total > 0 && count === stats.maxCount && stats.maxCount > 0;
        const isLeast = stats.total > 0 && count === stats.minCount && !isMost;

        let bg = '#0284c7';
        let pctColor = '#0284c7';

        if (isMost) {
            bg = '#059669';
            pctColor = '#059669';
        } else if (isLeast) {
            bg = '#e11d48';
            pctColor = '#e11d48';
        } else if (digit === 4 || digit === 5) {
            bg = '#f59e0b';
            pctColor = '#d97706';
        }

        return { bg, pctColor, isCurrent };
    };

    return (
        <div
            data-mgh-root="true"
            style={{
                background: '#f8fafc',
                color: '#0f172a',
                borderBottom: '2px solid #cbd5e1',
                fontFamily: 'system-ui, -apple-system, sans-serif',
            }}
        >
            <div
                style={{
                    background: '#b91c1c',
                    color: '#ffffff',
                    padding: '6px 14px',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: 0.4,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                }}
            >
                <span>WELCOME TO MASIAI GOLDEN HUB — YOUR HUB FOR TRADING KNOWLEDGE, DERIV INDICES, AND MORE</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ color: wsStatus === 'Live' ? '#bbf7d0' : '#fde047' }}>● {wsStatus}</span>
                    <label htmlFor="mgh-symbol" style={{ color: '#fde047' }}>
                        Index:
                    </label>
                    <select
                        id="mgh-symbol"
                        value={symbol}
                        onChange={e => setSymbol(e.target.value)}
                        style={{
                            background: '#7f1d1d',
                            color: '#ffffff',
                            border: '1px solid #fca5a5',
                            borderRadius: 4,
                            padding: '2px 6px',
                            fontSize: 11,
                            fontWeight: 600,
                        }}
                    >
                        <option value="R_10">Volatility 10 (R_10)</option>
                        <option value="R_25">Volatility 25 (R_25)</option>
                        <option value="R_50">Volatility 50 (R_50)</option>
                        <option value="R_75">Volatility 75 (R_75)</option>
                        <option value="R_100">Volatility 100 (R_100)</option>
                    </select>
                </div>
            </div>

            <div
                style={{
                    background: '#003b8e',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    overflowX: 'auto',
                    padding: '0 8px',
                    gap: 4,
                }}
            >
                {NAV_ITEMS.map(item => {
                    const isActive = activeNav === item;
                    return (
                        <button
                            key={item}
                            type="button"
                            onClick={() => setActiveNav(item)}
                            style={{
                                background: isActive ? '#0052cc' : 'transparent',
                                color: '#ffffff',
                                border: 'none',
                                borderBottom: isActive ? '3px solid #f59e0b' : '3px solid transparent',
                                padding: '10px 12px',
                                fontSize: 12,
                                fontWeight: isActive ? 700 : 600,
                                whiteSpace: 'nowrap',
                                cursor: 'pointer',
                            }}
                        >
                            {item}
                        </button>
                    );
                })}
            </div>

            {activeNav === 'Analysis Tool' ? (
                <div style={{ padding: '12px 16px', maxWidth: 1040, margin: '0 auto' }}>
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 8,
                            marginBottom: 12,
                        }}
                    >
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {(
                                ['Digits', 'Signals', 'Analysis Tool', 'SL Tools', 'All Analysis', 'Tick Analyser'] as const
                            ).map(tab => {
                                const active = subTab === tab;
                                return (
                                    <button
                                        key={tab}
                                        type="button"
                                        onClick={() => setSubTab(tab)}
                                        style={{
                                            padding: '6px 12px',
                                            borderRadius: 6,
                                            border: active ? '1px solid #0284c7' : '1px solid #cbd5e1',
                                            background: active ? '#0284c7' : '#ffffff',
                                            color: active ? '#ffffff' : '#1e293b',
                                            fontWeight: 600,
                                            fontSize: 12,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {tab}
                                    </button>
                                );
                            })}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <button
                                type="button"
                                onClick={() => setExecutionMode(prev => (prev === 'FAST' ? 'SAFE' : 'FAST'))}
                                style={{
                                    background: '#e2e8f0',
                                    color: '#0f172a',
                                    border: '1px solid #94a3b8',
                                    borderRadius: 6,
                                    padding: '6px 10px',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                }}
                            >
                                Execution: {executionMode}
                            </button>
                            <span
                                style={{
                                    background: '#1d4ed8',
                                    color: '#ffffff',
                                    borderRadius: 6,
                                    padding: '6px 12px',
                                    fontSize: 12,
                                    fontWeight: 700,
                                }}
                            >
                                Trading Configuration
                            </span>
                        </div>
                    </div>

                    <div
                        style={{
                            background: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderRadius: 8,
                            padding: '12px 16px',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: 6,
                                flexWrap: 'wrap',
                                gap: 8,
                            }}
                        >
                            <div style={{ fontSize: 24, fontWeight: 800, color: '#0f172a' }}>{lastQuote}</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                                <span style={{ fontWeight: 600 }}>Ticks window:</span>
                                <input
                                    type="number"
                                    min={50}
                                    max={5000}
                                    value={windowInput}
                                    onChange={e => applyWindowSize(e.target.value)}
                                    style={{
                                        width: 78,
                                        padding: '4px 8px',
                                        borderRadius: 6,
                                        border: '1px solid #94a3b8',
                                        background: '#ffffff',
                                        color: '#0f172a',
                                        fontWeight: 700,
                                    }}
                                />
                                <span style={{ color: '#64748b' }}>(50–5000)</span>
                            </div>
                        </div>

                        <div style={{ fontSize: 11, color: '#64748b', marginBottom: 10 }}>{socketNote}</div>

                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: 12,
                                fontWeight: 600,
                                color: '#334155',
                                marginBottom: 14,
                            }}
                        >
                            <span>
                                Last {windowSize} ticks digit distribution ({subTab})
                            </span>
                            <span
                                style={{
                                    background: '#f1f5f9',
                                    padding: '2px 8px',
                                    borderRadius: 4,
                                    border: '1px solid #cbd5e1',
                                }}
                            >
                                {stats.total}/{windowSize}
                            </span>
                        </div>

                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(64px, 1fr))',
                                gap: 10,
                                justifyItems: 'center',
                            }}
                        >
                            {stats.counts.map((count, digit) => {
                                const pct = stats.total > 0 ? ((count / stats.total) * 100).toFixed(1) : '0.0';
                                const { bg, pctColor, isCurrent } = getCircleStyle(digit, count);

                                return (
                                    <div
                                        key={digit}
                                        style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'center',
                                            gap: 4,
                                        }}
                                    >
                                        <div
                                            style={{
                                                width: 46,
                                                height: 46,
                                                borderRadius: '9999px',
                                                background: bg,
                                                color: '#ffffff',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                fontWeight: 700,
                                                fontSize: 15,
                                                boxShadow: isCurrent
                                                    ? '0 0 0 3px #7c3aed, 0 0 0 5px #ddd6fe'
                                                    : 'none',
                                            }}
                                        >
                                            {digit}
                                        </div>
                                        <span style={{ fontSize: 11, fontWeight: 700, color: pctColor }}>{pct}%</span>
                                    </div>
                                );
                            })}
                        </div>

                        <div
                            style={{
                                marginTop: 14,
                                paddingTop: 10,
                                borderTop: '1px solid #f1f5f9',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 10,
                                fontSize: 11,
                                color: '#475569',
                            }}
                        >
                            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                                <span>
                                    <strong style={{ color: '#7c3aed' }}>Ring:</strong> current digit / most
                                </span>
                                <span>
                                    <strong style={{ color: '#e11d48' }}>Red / Least:</strong> least frequency
                                </span>
                            </div>
                            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontWeight: 600 }}>
                                <span>Even: {stats.evenPct}%</span>
                                <span>Odd: {stats.oddPct}%</span>
                                <span>Over 4: {stats.over4Pct}%</span>
                                <span>Under 5: {stats.under5Pct}%</span>
                            </div>
                        </div>
                    </div>
                </div>
            ) : activeNav === 'Risk Calculator' ? (
                <div style={{ padding: '14px 16px', maxWidth: 820, margin: '0 auto' }}>
                    <div
                        style={{
                            background: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderRadius: 8,
                            padding: 16,
                        }}
                    >
                        <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Martingale & Stake Risk Calculator</h3>
                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                            <label style={{ fontSize: 12, fontWeight: 600 }}>
                                Base Stake (USD)
                                <input
                                    type="number"
                                    step="0.1"
                                    value={stake}
                                    onChange={e => setStake(e.target.value)}
                                    style={{
                                        display: 'block',
                                        marginTop: 4,
                                        padding: 6,
                                        borderRadius: 6,
                                        border: '1px solid #94a3b8',
                                    }}
                                />
                            </label>
                            <label style={{ fontSize: 12, fontWeight: 600 }}>
                                Multiplier
                                <input
                                    type="number"
                                    step="0.1"
                                    value={multiplier}
                                    onChange={e => setMultiplier(e.target.value)}
                                    style={{
                                        display: 'block',
                                        marginTop: 4,
                                        padding: 6,
                                        borderRadius: 6,
                                        border: '1px solid #94a3b8',
                                    }}
                                />
                            </label>
                            <label style={{ fontSize: 12, fontWeight: 600 }}>
                                Recovery Steps
                                <input
                                    type="number"
                                    min={1}
                                    max={12}
                                    value={maxSteps}
                                    onChange={e => setMaxSteps(e.target.value)}
                                    style={{
                                        display: 'block',
                                        marginTop: 4,
                                        padding: 6,
                                        borderRadius: 6,
                                        border: '1px solid #94a3b8',
                                    }}
                                />
                            </label>
                        </div>
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                                gap: 8,
                            }}
                        >
                            {martingaleProjection.map(row => (
                                <div
                                    key={row.step}
                                    style={{
                                        background: '#f8fafc',
                                        border: '1px solid #e2e8f0',
                                        borderRadius: 6,
                                        padding: 8,
                                        fontSize: 12,
                                    }}
                                >
                                    <strong>Step {row.step}</strong>
                                    <div>Stake: ${row.nextStake.toFixed(2)}</div>
                                    <div style={{ color: '#64748b' }}>Total Risk: ${row.totalRisk.toFixed(2)}</div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            ) : (
                <div style={{ padding: '14px 16px', maxWidth: 960, margin: '0 auto' }}>
                    <div
                        style={{
                            background: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderRadius: 8,
                            padding: 16,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 12,
                        }}
                    >
                        <div>
                            <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Masiai Golden Hub — {activeNav}</h3>
                            <p style={{ margin: 0, fontSize: 13, color: '#475569' }}>
                                Active symbol: <strong>{symbol}</strong> | Live tick: <strong>{lastQuote}</strong>
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setActiveNav('Analysis Tool')}
                            style={{
                                background: '#003b8e',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: 6,
                                padding: '8px 14px',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                            }}
                        >
                            Back to Analysis Tool
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default LiveDigitAnalyzer;

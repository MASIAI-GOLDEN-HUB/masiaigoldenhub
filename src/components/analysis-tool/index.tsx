// @ts-nocheck
import React, { useEffect, useMemo, useRef, useState } from 'react';

type SubTab = 'dcircles' | 'signals' | 'analysis_tool' | 'sl_tools' | 'all_analysis' | 'tick_analyser';

interface SymbolOption {
    symbol: string;
    display_name: string;
}

const DEFAULT_SYMBOLS: SymbolOption[] = [
    { symbol: '1HZ10V', display_name: 'Volatility 10 (1s) Index' },
    { symbol: '1HZ25V', display_name: 'Volatility 25 (1s) Index' },
    { symbol: '1HZ50V', display_name: 'Volatility 50 (1s) Index' },
    { symbol: '1HZ75V', display_name: 'Volatility 75 (1s) Index' },
    { symbol: '1HZ100V', display_name: 'Volatility 100 (1s) Index' },
    { symbol: 'R_10', display_name: 'Volatility 10 Index' },
    { symbol: 'R_25', display_name: 'Volatility 25 Index' },
    { symbol: 'R_50', display_name: 'Volatility 50 Index' },
    { symbol: 'R_75', display_name: 'Volatility 75 Index' },
    { symbol: 'R_100', display_name: 'Volatility 100 Index' },
    { symbol: 'JD10', display_name: 'Jump 10 Index' },
    { symbol: 'JD25', display_name: 'Jump 25 Index' },
    { symbol: 'JD50', display_name: 'Jump 50 Index' },
    { symbol: 'JD75', display_name: 'Jump 75 Index' },
    { symbol: 'JD100', display_name: 'Jump 100 Index' },
];

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';

function extractLastDigit(price: number, pipSize: number): number {
    const fixed = price.toFixed(pipSize);
    const ch = fixed[fixed.length - 1];
    const d = Number(ch);
    return Number.isNaN(d) ? 0 : d;
}

const AnalysisTool: React.FC = () => {
    const [activeSubTab, setActiveSubTab] = useState<SubTab>('dcircles');
    const [symbols, setSymbols] = useState<SymbolOption[]>(DEFAULT_SYMBOLS);
    const [selectedSymbol, setSelectedSymbol] = useState<string>('1HZ10V');
    const [ticksWindow, setTicksWindow] = useState<number>(1000);
    const [overUnderBarrier, setOverUnderBarrier] = useState<number>(5);
    const [wideEye, setWideEye] = useState<boolean>(false);
    const [launchAi, setLaunchAi] = useState<boolean>(false);

    const [prices, setPrices] = useState<number[]>([]);
    const [pipSize, setPipSize] = useState<number>(2);
    const [status, setStatus] = useState<'connecting' | 'live' | 'error'>('connecting');

    // SL Tools calculator state
    const [stake, setStake] = useState<number>(1);
    const [martingaleMultiplier, setMartingaleMultiplier] = useState<number>(2.1);
    const [maxSteps, setMaxSteps] = useState<number>(5);

    const wsRef = useRef<WebSocket | null>(null);
    const subIdRef = useRef<string | null>(null);

    useEffect(() => {
        let isMounted = true;
        setStatus('connecting');
        setPrices([]);

        const ws = new WebSocket(WS_URL);
        wsRef.current = ws;

        ws.onopen = () => {
            if (!isMounted) return;
            ws.send(JSON.stringify({ active_symbols: 'brief', product_type: 'basic' }));
            ws.send(
                JSON.stringify({
                    ticks_history: selectedSymbol,
                    end: 'latest',
                    count: Math.min(Math.max(ticksWindow, 50), 5000),
                    style: 'ticks',
                    subscribe: 1,
                })
            );
        };

        ws.onmessage = event => {
            if (!isMounted) return;
            try {
                const data = JSON.parse(event.data);
                if (data.error) {
                    // A failed symbol list must not kill the tick stream; only ticks errors matter.
                    if (data.echo_req?.ticks_history) setStatus('error');
                    return;
                }
                if (data.msg_type === 'active_symbols' && Array.isArray(data.active_symbols)) {
                    const synthetics = data.active_symbols
                        .filter((s: any) => s.market === 'synthetic_index' && (s.exchange_is_open ?? true))
                        .map((s: any) => ({
                            symbol: s.underlying_symbol ?? s.symbol,
                            display_name: s.underlying_symbol_name ?? s.display_name ?? s.underlying_symbol ?? s.symbol,
                        }))
                        .filter((s: any) => s.symbol);
                    if (synthetics.length > 0) {
                        setSymbols(synthetics);
                    }
                }
                if (data.msg_type === 'history' && data.history?.prices) {
                    const pSize = typeof data.pip_size === 'number' ? data.pip_size : 2;
                    setPipSize(pSize);
                    setPrices(data.history.prices.map((p: number | string) => Number(p)));
                    if (data.subscription?.id) subIdRef.current = data.subscription.id;
                    setStatus('live');
                }
                if (data.msg_type === 'tick' && data.tick?.quote !== undefined) {
                    if (typeof data.tick.pip_size === 'number') setPipSize(data.tick.pip_size);
                    if (data.subscription?.id) subIdRef.current = data.subscription.id;
                    setPrices(prev => {
                        const limit = Math.min(Math.max(ticksWindow, 50), 5000);
                        const next = [...prev, Number(data.tick.quote)];
                        return next.length > limit ? next.slice(next.length - limit) : next;
                    });
                    setStatus('live');
                }
            } catch {
                // ignore malformed frames
            }
        };

        ws.onerror = () => {
            if (isMounted) setStatus('error');
        };

        return () => {
            isMounted = false;
            if (ws.readyState === WebSocket.OPEN && subIdRef.current) {
                ws.send(JSON.stringify({ forget: subIdRef.current }));
            }
            ws.close();
        };
    }, [selectedSymbol, ticksWindow]);

    const stats = useMemo(() => {
        const limit = Math.min(Math.max(ticksWindow, 50), 5000);
        const slice = prices.slice(-limit);
        const total = slice.length;
        const digits = slice.map(p => extractLastDigit(p, pipSize));
        const counts = Array(10).fill(0);
        digits.forEach(d => {
            counts[d] += 1;
        });

        const percentages = counts.map(c => (total > 0 ? (c / total) * 100 : 0));
        let maxDigit = 0;
        let minDigit = 0;
        for (let i = 1; i < 10; i++) {
            if (counts[i] > counts[maxDigit]) maxDigit = i;
            if (counts[i] < counts[minDigit]) minDigit = i;
        }

        const currentPrice = slice.length > 0 ? slice[slice.length - 1] : null;
        const currentDigit = digits.length > 0 ? digits[digits.length - 1] : null;

        const evenCount = digits.filter(d => d % 2 === 0).length;
        const oddCount = total - evenCount;
        const evenPct = total > 0 ? (evenCount / total) * 100 : 0;
        const oddPct = total > 0 ? (oddCount / total) * 100 : 0;

        const underCount = digits.filter(d => d < overUnderBarrier).length;
        const equalCount = digits.filter(d => d === overUnderBarrier).length;
        const overCount = digits.filter(d => d > overUnderBarrier).length;
        const underPct = total > 0 ? (underCount / total) * 100 : 0;
        const equalPct = total > 0 ? (equalCount / total) * 100 : 0;
        const overPct = total > 0 ? (overCount / total) * 100 : 0;

        const recentDigits = digits.slice(-15);
        const recentEO = digits.slice(-10).map(d => (d % 2 === 0 ? 'E' : 'O'));
        const recentUO = digits.slice(-10).map(d => (d > overUnderBarrier ? 'O' : d < overUnderBarrier ? 'U' : '='));

        // Consecutive losing/matching digit streak detection for Over/Under
        let streakType: 'under' | 'over' | null = null;
        let streakCount = 0;
        for (let i = digits.length - 1; i >= 0; i--) {
            const d = digits[i];
            if (d <= overUnderBarrier) {
                if (streakType === null || streakType === 'under') {
                    streakType = 'under';
                    streakCount++;
                } else break;
            } else {
                if (streakType === null || streakType === 'over') {
                    streakType = 'over';
                    streakCount++;
                } else break;
            }
        }

        return {
            total,
            digits,
            counts,
            percentages,
            maxDigit,
            minDigit,
            currentPrice,
            currentDigit,
            evenCount,
            oddCount,
            evenPct,
            oddPct,
            underCount,
            equalCount,
            overCount,
            underPct,
            equalPct,
            overPct,
            recentDigits,
            recentEO,
            recentUO,
            streakType,
            streakCount,
        };
    }, [prices, pipSize, ticksWindow, overUnderBarrier]);

    const martingaleSchedule = useMemo(() => {
        const rows = [];
        let cumulative = 0;
        for (let step = 1; step <= maxSteps; step++) {
            const stepStake = Number((stake * Math.pow(martingaleMultiplier, step - 1)).toFixed(2));
            cumulative = Number((cumulative + stepStake).toFixed(2));
            rows.push({ step, stepStake, cumulative });
        }
        return rows;
    }, [stake, martingaleMultiplier, maxSteps]);

    const subTabs: { id: SubTab; label: string }[] = [
        { id: 'dcircles', label: 'Dcircles' },
        { id: 'signals', label: 'Signals' },
        { id: 'analysis_tool', label: 'Analysis Tool' },
        { id: 'sl_tools', label: 'SL Tools' },
        { id: 'all_analysis', label: 'All Analysis' },
        { id: 'tick_analyser', label: 'Tick Analyser' },
    ];

    return (
        <div
            style={{
                padding: '16px',
                backgroundColor: '#f5f7fa',
                minHeight: 'calc(100vh - 110px)',
                fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
                color: '#1e293b',
            }}
        >
            {/* Top Sub-Navigation Pills */}
            <div
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '8px',
                    marginBottom: '16px',
                    backgroundColor: '#ffffff',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                }}
            >
                {subTabs.map(tab => {
                    const active = activeSubTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            onClick={() => setActiveSubTab(tab.id)}
                            style={{
                                padding: '8px 16px',
                                borderRadius: '8px',
                                border: active ? '1px solid #0284c7' : '1px solid #e2e8f0',
                                backgroundColor: active ? '#0284c7' : '#ffffff',
                                color: active ? '#ffffff' : '#334155',
                                fontWeight: 600,
                                fontSize: '13px',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                            }}
                        >
                            {tab.label}
                        </button>
                    );
                })}
                <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
                    <span
                        style={{
                            width: '9px',
                            height: '9px',
                            borderRadius: '50%',
                            backgroundColor:
                                status === 'live' ? '#16a34a' : status === 'connecting' ? '#f59e0b' : '#dc2626',
                        }}
                    />
                    <span style={{ fontWeight: 600, color: '#475569' }}>
                        {status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting...' : 'Reconnecting'}
                    </span>
                </div>
            </div>

            {/* Market & Ticks Header Card */}
            <div
                style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '12px',
                    padding: '16px 20px',
                    marginBottom: '16px',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                }}
            >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '14px' }}>
                    <button
                        onClick={() => setWideEye(v => !v)}
                        style={{
                            padding: '7px 14px',
                            borderRadius: '20px',
                            border: 'none',
                            backgroundColor: wideEye ? '#dc2626' : '#ef4444',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '12px',
                            cursor: 'pointer',
                        }}
                    >
                        {wideEye ? 'Wide Eye: ON' : 'Wide Eye'}
                    </button>
                    <button
                        onClick={() => setLaunchAi(v => !v)}
                        style={{
                            padding: '7px 14px',
                            borderRadius: '20px',
                            border: 'none',
                            backgroundColor: launchAi ? '#0369a1' : '#0284c7',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '12px',
                            cursor: 'pointer',
                        }}
                    >
                        {launchAi ? 'AI Active' : 'Launch AI'}
                    </button>
                    <span style={{ fontSize: '12px', color: '#64748b', marginLeft: 'auto', fontWeight: 600 }}>
                        MASIAI GOLDEN HUB • {stats.total}/{ticksWindow} ticks
                    </span>
                </div>

                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: '16px',
                        alignItems: 'center',
                    }}
                >
                    <div>
                        <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px' }}>
                            Select Market:
                        </label>
                        <select
                            value={selectedSymbol}
                            onChange={e => setSelectedSymbol(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '9px 12px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                fontSize: '14px',
                                fontWeight: 600,
                                backgroundColor: '#ffffff',
                            }}
                        >
                            {symbols.map(s => (
                                <option key={s.symbol} value={s.symbol}>
                                    {s.display_name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            backgroundColor: '#f8fafc',
                            padding: '10px 16px',
                            borderRadius: '10px',
                            border: '1px solid #e2e8f0',
                        }}
                    >
                        <div>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>Live Quote</div>
                            <div style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a' }}>
                                {stats.currentPrice !== null ? stats.currentPrice.toFixed(pipSize) : '---'}
                            </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>Last Digit</div>
                            <div style={{ fontSize: '24px', fontWeight: 800, color: '#0284c7' }}>
                                {stats.currentDigit !== null ? stats.currentDigit : '-'}
                            </div>
                        </div>
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '6px' }}>
                            Ticks window (50–5000):
                        </label>
                        <input
                            type='number'
                            min={50}
                            max={5000}
                            step={50}
                            value={ticksWindow}
                            onChange={e => setTicksWindow(Math.min(5000, Math.max(50, Number(e.target.value) || 1000)))}
                            style={{
                                width: '100%',
                                padding: '9px 12px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                fontSize: '14px',
                                fontWeight: 600,
                            }}
                        />
                    </div>
                </div>
            </div>

            {/* AI Banner when Launch AI or Wide Eye is toggled */}
            {(launchAi || wideEye) && (
                <div
                    style={{
                        backgroundColor: '#eff6ff',
                        border: '1px solid #93c5fd',
                        borderRadius: '10px',
                        padding: '12px 16px',
                        marginBottom: '16px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                    }}
                >
                    <div>
                        <strong style={{ color: '#1d4ed8' }}>AI Digit Signal Scan:</strong>{' '}
                        <span>
                            Most frequent digit is <strong>{stats.maxDigit}</strong> (
                            {stats.percentages[stats.maxDigit].toFixed(1)}%), least frequent is{' '}
                            <strong>{stats.minDigit}</strong> ({stats.percentages[stats.minDigit].toFixed(1)}%).
                            {stats.streakCount >= 3 && (
                                <>
                                    {' '}
                                    Alert: <strong>{stats.streakCount} consecutive</strong>{' '}
                                    {stats.streakType === 'under'
                                        ? `digits ≤ ${overUnderBarrier} — watch for Over ${overUnderBarrier} reversal!`
                                        : `digits > ${overUnderBarrier} — watch for Under ${overUnderBarrier} reversal!`}
                                </>
                            )}
                        </span>
                    </div>
                </div>
            )}

            {/* SUB-TAB 1: DCIRCLES & SUB-TAB 3: ANALYSIS TOOL & SUB-TAB 5: ALL ANALYSIS */}
            {(activeSubTab === 'dcircles' || activeSubTab === 'analysis_tool' || activeSubTab === 'all_analysis') && (
                <>
                    {/* Last N Ticks Digit Distribution Circles */}
                    <div
                        style={{
                            backgroundColor: '#ffffff',
                            borderRadius: '12px',
                            padding: '20px',
                            marginBottom: '16px',
                            boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: '18px',
                            }}
                        >
                            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
                                Last {stats.total} ticks digit distribution
                            </h3>
                            <span style={{ fontSize: '12px', color: '#64748b' }}>
                                {stats.total}/{ticksWindow}
                            </span>
                        </div>

                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(68px, 1fr))',
                                gap: '12px',
                                justifyItems: 'center',
                            }}
                        >
                            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit => {
                                const isCurrent = stats.currentDigit === digit;
                                const isMost = stats.maxDigit === digit && stats.total > 0;
                                const isLeast = stats.minDigit === digit && stats.total > 0;

                                let bg = '#f1f5f9';
                                let textColor = '#0f172a';
                                let border = '2px solid #cbd5e1';

                                if (isCurrent) {
                                    bg = '#0284c7';
                                    textColor = '#ffffff';
                                    border = '2px solid #0369a1';
                                } else if (isMost) {
                                    bg = '#16a34a';
                                    textColor = '#ffffff';
                                    border = '2px solid #15803d';
                                } else if (isLeast) {
                                    bg = '#ef4444';
                                    textColor = '#ffffff';
                                    border = '2px solid #dc2626';
                                }

                                return (
                                    <div key={digit} style={{ textAlign: 'center' }}>
                                        <div style={{ height: '14px', fontSize: '11px', color: '#0284c7', fontWeight: 800 }}>
                                            {isCurrent ? '▼' : ''}
                                        </div>
                                        <div
                                            title={`${stats.counts[digit]} of ${stats.total} ticks`}
                                            style={{
                                                width: '56px',
                                                height: '56px',
                                                borderRadius: '50%',
                                                backgroundColor: bg,
                                                color: textColor,
                                                border,
                                                display: 'flex',
                                                flexDirection: 'column',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                boxShadow: isCurrent ? '0 0 0 4px rgba(2,132,199,0.2)' : 'none',
                                                transition: 'all 0.2s ease',
                                            }}
                                        >
                                            <span style={{ fontSize: '16px', fontWeight: 800, lineHeight: 1.1 }}>
                                                {digit}
                                            </span>
                                            <span style={{ fontSize: '10px', fontWeight: 600, opacity: 0.9 }}>
                                                {stats.percentages[digit].toFixed(1)}%
                                            </span>
                                        </div>
                                        <div style={{ fontSize: '10px', color: '#64748b', marginTop: '4px' }}>
                                            {stats.counts[digit]}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'center',
                                gap: '18px',
                                marginTop: '16px',
                                fontSize: '12px',
                                color: '#64748b',
                                flexWrap: 'wrap',
                            }}
                        >
                            <span>
                                <strong style={{ color: '#0284c7' }}>●</strong> current digit ({stats.currentDigit ?? '-'})
                            </span>
                            <span>
                                <strong style={{ color: '#16a34a' }}>●</strong> most frequency ({stats.maxDigit})
                            </span>
                            <span>
                                <strong style={{ color: '#ef4444' }}>●</strong> least frequency ({stats.minDigit})
                            </span>
                        </div>
                    </div>

                    {/* Recent E/O + Over/Under Card */}
                    <div
                        style={{
                            backgroundColor: '#ffffff',
                            borderRadius: '12px',
                            padding: '20px',
                            marginBottom: '16px',
                            boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                        }}
                    >
                        <div style={{ marginBottom: '16px' }}>
                            <div style={{ fontSize: '14px', fontWeight: 700, marginBottom: '10px' }}>Recent E/O</div>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                {stats.recentEO.map((item, idx) => (
                                    <span
                                        key={idx}
                                        style={{
                                            width: '28px',
                                            height: '28px',
                                            borderRadius: '50%',
                                            backgroundColor: item === 'E' ? '#16a34a' : '#ef4444',
                                            color: '#ffffff',
                                            fontWeight: 700,
                                            fontSize: '12px',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                        }}
                                    >
                                        {item}
                                    </span>
                                ))}
                            </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                            <label style={{ fontSize: '14px', fontWeight: 700 }}>Over/Under:</label>
                            <select
                                value={overUnderBarrier}
                                onChange={e => setOverUnderBarrier(Number(e.target.value))}
                                style={{
                                    padding: '6px 14px',
                                    borderRadius: '8px',
                                    border: '1px solid #cbd5e1',
                                    fontWeight: 700,
                                    fontSize: '14px',
                                }}
                            >
                                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => (
                                    <option key={n} value={n}>
                                        {n}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                                gap: '12px',
                                marginBottom: '16px',
                            }}
                        >
                            {/* Under */}
                            <div
                                style={{
                                    padding: '12px',
                                    borderRadius: '10px',
                                    border: '1px solid #e2e8f0',
                                    textAlign: 'center',
                                }}
                            >
                                <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>
                                    Under ({'<'} {overUnderBarrier})
                                </div>
                                <div style={{ fontSize: '20px', fontWeight: 800, margin: '6px 0' }}>
                                    {stats.underCount}{' '}
                                    <span style={{ fontSize: '12px', color: '#64748b' }}>
                                        ({stats.underPct.toFixed(1)}%)
                                    </span>
                                </div>
                                <div style={{ height: '6px', backgroundColor: '#e2e8f0', borderRadius: '4px' }}>
                                    <div
                                        style={{
                                            width: `${stats.underPct}%`,
                                            height: '100%',
                                            backgroundColor: '#16a34a',
                                            borderRadius: '4px',
                                        }}
                                    />
                                </div>
                            </div>

                            {/* Equal */}
                            <div
                                style={{
                                    padding: '12px',
                                    borderRadius: '10px',
                                    border: '1px solid #e2e8f0',
                                    textAlign: 'center',
                                }}
                            >
                                <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>
                                    Equal (= {overUnderBarrier})
                                </div>
                                <div style={{ fontSize: '20px', fontWeight: 800, margin: '6px 0' }}>
                                    {stats.equalCount}{' '}
                                    <span style={{ fontSize: '12px', color: '#64748b' }}>
                                        ({stats.equalPct.toFixed(1)}%)
                                    </span>
                                </div>
                                <div style={{ height: '6px', backgroundColor: '#e2e8f0', borderRadius: '4px' }}>
                                    <div
                                        style={{
                                            width: `${stats.equalPct}%`,
                                            height: '100%',
                                            backgroundColor: '#0284c7',
                                            borderRadius: '4px',
                                        }}
                                    />
                                </div>
                            </div>

                            {/* Over */}
                            <div
                                style={{
                                    padding: '12px',
                                    borderRadius: '10px',
                                    border: '1px solid #e2e8f0',
                                    textAlign: 'center',
                                }}
                            >
                                <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>
                                    Over ({'>'} {overUnderBarrier})
                                </div>
                                <div style={{ fontSize: '20px', fontWeight: 800, margin: '6px 0' }}>
                                    {stats.overCount}{' '}
                                    <span style={{ fontSize: '12px', color: '#64748b' }}>
                                        ({stats.overPct.toFixed(1)}%)
                                    </span>
                                </div>
                                <div style={{ height: '6px', backgroundColor: '#e2e8f0', borderRadius: '4px' }}>
                                    <div
                                        style={{
                                            width: `${stats.overPct}%`,
                                            height: '100%',
                                            backgroundColor: '#ef4444',
                                            borderRadius: '4px',
                                        }}
                                    />
                                </div>
                            </div>
                        </div>

                        <div>
                            <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '8px' }}>
                                Recent U / = / O
                            </div>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                {stats.recentUO.map((item, idx) => (
                                    <span
                                        key={idx}
                                        style={{
                                            width: '28px',
                                            height: '28px',
                                            borderRadius: '50%',
                                            backgroundColor:
                                                item === 'U' ? '#16a34a' : item === 'O' ? '#ef4444' : '#0284c7',
                                            color: '#ffffff',
                                            fontWeight: 700,
                                            fontSize: '12px',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                        }}
                                    >
                                        {item}
                                    </span>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Even / Odd Card */}
                    <div
                        style={{
                            backgroundColor: '#ffffff',
                            borderRadius: '12px',
                            padding: '20px',
                            marginBottom: '16px',
                            boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                        }}
                    >
                        <h3 style={{ margin: '0 0 14px 0', fontSize: '15px', fontWeight: 700 }}>Even/Odd</h3>
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: '1fr 1fr',
                                gap: '16px',
                                textAlign: 'center',
                            }}
                        >
                            <div style={{ padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                                <div style={{ fontWeight: 700, fontSize: '14px' }}>Even</div>
                                <div style={{ fontSize: '22px', fontWeight: 800, color: '#16a34a', margin: '6px 0' }}>
                                    {stats.evenPct.toFixed(1)}%
                                </div>
                                <div style={{ fontSize: '12px', color: '#64748b' }}>{stats.evenCount} ticks</div>
                            </div>
                            <div style={{ padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                                <div style={{ fontWeight: 700, fontSize: '14px' }}>Odd</div>
                                <div style={{ fontSize: '22px', fontWeight: 800, color: '#ef4444', margin: '6px 0' }}>
                                    {stats.oddPct.toFixed(1)}%
                                </div>
                                <div style={{ fontSize: '12px', color: '#64748b' }}>{stats.oddCount} ticks</div>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* SUB-TAB 2: SIGNALS */}
            {(activeSubTab === 'signals' || activeSubTab === 'all_analysis') && (
                <div
                    style={{
                        backgroundColor: '#ffffff',
                        borderRadius: '12px',
                        padding: '20px',
                        marginBottom: '16px',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                    }}
                >
                    <h3 style={{ margin: '0 0 12px 0', fontSize: '15px', fontWeight: 700 }}>
                        Live Digit Signals ({selectedSymbol})
                    </h3>
                    <div style={{ display: 'grid', gap: '10px' }}>
                        <div
                            style={{
                                padding: '12px',
                                borderRadius: '8px',
                                backgroundColor: '#f8fafc',
                                border: '1px solid #e2e8f0',
                            }}
                        >
                            <strong>Over/Under Strategy Trigger (Barrier {overUnderBarrier}):</strong>{' '}
                            {stats.streakCount >= 3 ? (
                                <span style={{ color: '#16a34a', fontWeight: 700 }}>
                                    READY — {stats.streakCount} consecutive{' '}
                                    {stats.streakType === 'under'
                                        ? `digits ≤ ${overUnderBarrier}. Wait for 1 winning digit > ${overUnderBarrier} confirmation.`
                                        : `digits > ${overUnderBarrier}. Wait for 1 winning digit ≤ ${overUnderBarrier} confirmation.`}
                                </span>
                            ) : (
                                <span style={{ color: '#64748b' }}>
                                    Waiting for 3+ consecutive losing digits (Current streak: {stats.streakCount})
                                </span>
                            )}
                        </div>
                        <div
                            style={{
                                padding: '12px',
                                borderRadius: '8px',
                                backgroundColor: '#f8fafc',
                                border: '1px solid #e2e8f0',
                            }}
                        >
                            <strong>Matches / Differs Bias:</strong> Highest digit is{' '}
                            <strong>{stats.maxDigit}</strong> ({stats.percentages[stats.maxDigit].toFixed(1)}%) —
                            Lowest digit is <strong>{stats.minDigit}</strong> (
                            {stats.percentages[stats.minDigit].toFixed(1)}%)
                        </div>
                        <div
                            style={{
                                padding: '12px',
                                borderRadius: '8px',
                                backgroundColor: '#f8fafc',
                                border: '1px solid #e2e8f0',
                            }}
                        >
                            <strong>Even / Odd Bias:</strong>{' '}
                            {stats.evenPct > stats.oddPct
                                ? `Even leading (${stats.evenPct.toFixed(1)}% vs ${stats.oddPct.toFixed(1)}%)`
                                : `Odd leading (${stats.oddPct.toFixed(1)}% vs ${stats.evenPct.toFixed(1)}%)`}
                        </div>
                    </div>
                </div>
            )}

            {/* SUB-TAB 4: SL TOOLS */}
            {(activeSubTab === 'sl_tools' || activeSubTab === 'all_analysis') && (
                <div
                    style={{
                        backgroundColor: '#ffffff',
                        borderRadius: '12px',
                        padding: '20px',
                        marginBottom: '16px',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                    }}
                >
                    <h3 style={{ margin: '0 0 14px 0', fontSize: '15px', fontWeight: 700 }}>
                        Stop-Loss & Martingale Recovery Planner
                    </h3>
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                            gap: '12px',
                            marginBottom: '16px',
                        }}
                    >
                        <div>
                            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>
                                Base Stake ($)
                            </label>
                            <input
                                type='number'
                                step='0.1'
                                min='0.35'
                                value={stake}
                                onChange={e => setStake(Math.max(0.35, Number(e.target.value) || 1))}
                                style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>
                                Multiplier
                            </label>
                            <input
                                type='number'
                                step='0.1'
                                min='1.1'
                                value={martingaleMultiplier}
                                onChange={e =>
                                    setMartingaleMultiplier(Math.max(1.1, Number(e.target.value) || 2.1))
                                }
                                style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>
                                Max Loss Steps (Stop-Loss)
                            </label>
                            <input
                                type='number'
                                min='1'
                                max='12'
                                value={maxSteps}
                                onChange={e => setMaxSteps(Math.min(12, Math.max(1, Number(e.target.value) || 5)))}
                                style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                            />
                        </div>
                    </div>

                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                        <thead>
                            <tr style={{ backgroundColor: '#f1f5f9', textAlign: 'left' }}>
                                <th style={{ padding: '8px 12px' }}>Step</th>
                                <th style={{ padding: '8px 12px' }}>Trade Stake ($)</th>
                                <th style={{ padding: '8px 12px' }}>Total Risk / Stop-Loss ($)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {martingaleSchedule.map(row => (
                                <tr key={row.step} style={{ borderBottom: '1px solid #e2e8f0' }}>
                                    <td style={{ padding: '8px 12px', fontWeight: 600 }}>Step {row.step}</td>
                                    <td style={{ padding: '8px 12px' }}>${row.stepStake.toFixed(2)}</td>
                                    <td style={{ padding: '8px 12px', fontWeight: 700, color: '#dc2626' }}>
                                        ${row.cumulative.toFixed(2)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* SUB-TAB 6: TICK ANALYSER */}
            {(activeSubTab === 'tick_analyser' || activeSubTab === 'all_analysis') && (
                <div
                    style={{
                        backgroundColor: '#ffffff',
                        borderRadius: '12px',
                        padding: '20px',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                    }}
                >
                    <h3 style={{ margin: '0 0 12px 0', fontSize: '15px', fontWeight: 700 }}>
                        Last 15 Digits Tape (Oldest → Latest)
                    </h3>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {stats.recentDigits.map((d, i) => (
                            <div
                                key={i}
                                style={{
                                    width: '36px',
                                    height: '36px',
                                    borderRadius: '8px',
                                    backgroundColor: i === stats.recentDigits.length - 1 ? '#0284c7' : '#f1f5f9',
                                    color: i === stats.recentDigits.length - 1 ? '#ffffff' : '#0f172a',
                                    fontWeight: 800,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    border: '1px solid #cbd5e1',
                                }}
                            >
                                {d}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

export default AnalysisTool;

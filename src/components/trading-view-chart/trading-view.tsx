import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface TradingViewComponentProps {
    symbol?: string;
    theme?: 'dark' | 'light';
}

interface MarketOption {
    symbol: string;
    label: string;
    defaultPipSize: number;
}

interface Candle {
    epoch: number;
    open: number;
    high: number;
    low: number;
    close: number;
}

interface TickPoint {
    epoch: number;
    quote: number;
    digit: number;
}

type TimeframeKey = 'ticks' | '1m' | '5m' | '15m' | '1h' | '4h';
type ChartMode = 'candles' | 'line';

const DERIV_MARKETS: MarketOption[] = [
    { symbol: '1HZ100V', label: 'Volatility 100 (1s) Index', defaultPipSize: 2 },
    { symbol: '1HZ75V', label: 'Volatility 75 (1s) Index', defaultPipSize: 2 },
    { symbol: '1HZ50V', label: 'Volatility 50 (1s) Index', defaultPipSize: 2 },
    { symbol: '1HZ25V', label: 'Volatility 25 (1s) Index', defaultPipSize: 2 },
    { symbol: '1HZ10V', label: 'Volatility 10 (1s) Index', defaultPipSize: 2 },
    { symbol: 'R_100', label: 'Volatility 100 Index', defaultPipSize: 2 },
    { symbol: 'R_75', label: 'Volatility 75 Index', defaultPipSize: 4 },
    { symbol: 'R_50', label: 'Volatility 50 Index', defaultPipSize: 4 },
    { symbol: 'R_25', label: 'Volatility 25 Index', defaultPipSize: 3 },
    { symbol: 'R_10', label: 'Volatility 10 Index', defaultPipSize: 3 },
    { symbol: 'JD100', label: 'Jump 100 Index', defaultPipSize: 2 },
    { symbol: 'JD75', label: 'Jump 75 Index', defaultPipSize: 2 },
    { symbol: 'JD50', label: 'Jump 50 Index', defaultPipSize: 2 },
    { symbol: 'JD25', label: 'Jump 25 Index', defaultPipSize: 2 },
    { symbol: 'JD10', label: 'Jump 10 Index', defaultPipSize: 2 },
];

const TIMEFRAMES: { key: TimeframeKey; label: string; granularity: number }[] = [
    { key: 'ticks', label: 'Ticks', granularity: 0 },
    { key: '1m', label: '1m', granularity: 60 },
    { key: '5m', label: '5m', granularity: 300 },
    { key: '15m', label: '15m', granularity: 900 },
    { key: '1h', label: '1h', granularity: 3600 },
    { key: '4h', label: '4h', granularity: 14400 },
];

const DERIV_WS_URL = 'wss://ws.derivws.com/websockets/v3?app_id=1089';

function resolveInitialMarket(incoming?: string): string {
    if (!incoming) return DERIV_MARKETS[0].symbol;
    const cleaned = incoming.replace(/^DERIV:/i, '').toUpperCase();
    const map: Record<string, string> = {
        VOLATILITY_100_1S_INDEX: '1HZ100V',
        VOLATILITY_75_1S_INDEX: '1HZ75V',
        VOLATILITY_50_1S_INDEX: '1HZ50V',
        VOLATILITY_25_1S_INDEX: '1HZ25V',
        VOLATILITY_10_1S_INDEX: '1HZ10V',
        VOLATILITY_100_INDEX: 'R_100',
        VOLATILITY_75_INDEX: 'R_75',
        VOLATILITY_50_INDEX: 'R_50',
        VOLATILITY_25_INDEX: 'R_25',
        VOLATILITY_10_INDEX: 'R_10',
    };
    const resolved = map[cleaned] || cleaned;
    return DERIV_MARKETS.some(m => m.symbol === resolved) ? resolved : DERIV_MARKETS[0].symbol;
}

function extractLastDigit(quote: number, pipSize: number): number {
    const fixed = quote.toFixed(Math.max(0, pipSize));
    const digit = Number(fixed[fixed.length - 1]);
    return Number.isNaN(digit) ? 0 : digit;
}

function formatClock(epochSec: number): string {
    if (!epochSec) return '--:--';
    const d = new Date(epochSec * 1000);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

const TradingViewComponent = ({ symbol, theme = 'dark' }: TradingViewComponentProps) => {
    const [selectedSymbol, setSelectedSymbol] = useState<string>(() => resolveInitialMarket(symbol));
    const [timeframe, setTimeframe] = useState<TimeframeKey>('1m');
    const [chartMode, setChartMode] = useState<ChartMode>('candles');
    const [candles, setCandles] = useState<Candle[]>([]);
    const [ticks, setTicks] = useState<TickPoint[]>([]);
    const [pipSize, setPipSize] = useState<number>(2);
    const [status, setStatus] = useState<'connecting' | 'live' | 'error'>('connecting');
    const [reconnectNonce, setReconnectNonce] = useState<number>(0);

    const wsRef = useRef<WebSocket | null>(null);
    const subIdRef = useRef<string | null>(null);

    useEffect(() => {
        if (symbol) {
            setSelectedSymbol(resolveInitialMarket(symbol));
        }
    }, [symbol]);

    const reconnect = useCallback(() => {
        setStatus('connecting');
        setReconnectNonce(n => n + 1);
    }, []);

    useEffect(() => {
        let active = true;
        const marketMeta = DERIV_MARKETS.find(m => m.symbol === selectedSymbol);
        const tfMeta = TIMEFRAMES.find(t => t.key === timeframe) || TIMEFRAMES[1];

        setStatus('connecting');
        setPipSize(marketMeta?.defaultPipSize ?? 2);
        setCandles([]);
        setTicks([]);
        subIdRef.current = null;

        const ws = new WebSocket(DERIV_WS_URL);
        wsRef.current = ws;

        ws.onopen = () => {
            if (!active) return;
            if (tfMeta.granularity === 0) {
                ws.send(
                    JSON.stringify({
                        ticks_history: selectedSymbol,
                        end: 'latest',
                        count: 120,
                        style: 'ticks',
                        subscribe: 1,
                    })
                );
            } else {
                ws.send(
                    JSON.stringify({
                        ticks_history: selectedSymbol,
                        end: 'latest',
                        count: 90,
                        style: 'candles',
                        granularity: tfMeta.granularity,
                        subscribe: 1,
                    })
                );
            }
        };

        ws.onmessage = event => {
            if (!active) return;
            try {
                const payload = JSON.parse(event.data);
                if (payload.error) {
                    setStatus('error');
                    return;
                }
                if (payload.subscription?.id) {
                    subIdRef.current = payload.subscription.id;
                }

                if (payload.msg_type === 'candles' && Array.isArray(payload.candles)) {
                    const parsed: Candle[] = payload.candles
                        .map((c: any) => ({
                            epoch: Number(c.epoch),
                            open: Number(c.open),
                            high: Number(c.high),
                            low: Number(c.low),
                            close: Number(c.close),
                        }))
                        .filter((c: Candle) => !Number.isNaN(c.close));
                    setCandles(parsed.slice(-90));
                    setStatus('live');
                } else if (payload.msg_type === 'ohlc' && payload.ohlc) {
                    const o = payload.ohlc;
                    const nextBar: Candle = {
                        epoch: Number(o.open_time ?? o.epoch),
                        open: Number(o.open),
                        high: Number(o.high),
                        low: Number(o.low),
                        close: Number(o.close),
                    };
                    if (!Number.isNaN(nextBar.close)) {
                        setCandles(prev => {
                            if (prev.length === 0) return [nextBar];
                            const last = prev[prev.length - 1];
                            if (last.epoch === nextBar.epoch) {
                                return [...prev.slice(0, -1), nextBar];
                            }
                            return [...prev.slice(-89), nextBar];
                        });
                        setStatus('live');
                    }
                } else if (payload.msg_type === 'history' && payload.history?.prices) {
                    const detectedPip =
                        typeof payload.pip_size === 'number' ? payload.pip_size : marketMeta?.defaultPipSize ?? 2;
                    setPipSize(detectedPip);
                    const prices: number[] = payload.history.prices;
                    const times: number[] = payload.history.times || [];
                    const historyPoints: TickPoint[] = prices.map((q, idx) => {
                        const numQ = Number(q);
                        return {
                            epoch: Number(times[idx] ?? Math.floor(Date.now() / 1000) - (prices.length - idx)),
                            quote: numQ,
                            digit: extractLastDigit(numQ, detectedPip),
                        };
                    });
                    setTicks(historyPoints.slice(-120));
                    setStatus('live');
                } else if (payload.msg_type === 'tick' && payload.tick?.quote !== undefined) {
                    const detectedPip =
                        typeof payload.tick.pip_size === 'number' ? payload.tick.pip_size : marketMeta?.defaultPipSize ?? 2;
                    setPipSize(detectedPip);
                    const numQ = Number(payload.tick.quote);
                    const point: TickPoint = {
                        epoch: Number(payload.tick.epoch ?? Math.floor(Date.now() / 1000)),
                        quote: numQ,
                        digit: extractLastDigit(numQ, detectedPip),
                    };
                    setTicks(prev => [...prev.slice(-119), point]);
                    setStatus('live');
                }
            } catch {
                // ignore malformed frames
            }
        };

        ws.onerror = () => {
            if (active) setStatus('error');
        };

        ws.onclose = () => {
            if (active) setStatus('error');
        };

        return () => {
            active = false;
            if (ws.readyState === WebSocket.OPEN && subIdRef.current) {
                ws.send(JSON.stringify({ forget: subIdRef.current }));
            }
            ws.close();
        };
    }, [selectedSymbol, timeframe, reconnectNonce]);

    const effectiveMode: ChartMode = timeframe === 'ticks' ? 'line' : chartMode;

    const latestSummary = useMemo(() => {
        if (timeframe === 'ticks') {
            const last = ticks[ticks.length - 1];
            if (!last) return { priceText: '---', digitText: '-', timeText: '--:--', isUp: true };
            const prev = ticks[ticks.length - 2];
            return {
                priceText: last.quote.toFixed(pipSize),
                digitText: String(last.digit),
                timeText: formatClock(last.epoch),
                isUp: prev ? last.quote >= prev.quote : true,
            };
        }
        const last = candles[candles.length - 1];
        if (!last) return { priceText: '---', digitText: '-', timeText: '--:--', isUp: true };
        return {
            priceText: last.close.toFixed(pipSize),
            digitText: String(extractLastDigit(last.close, pipSize)),
            timeText: formatClock(last.epoch),
            isUp: last.close >= last.open,
        };
    }, [timeframe, ticks, candles, pipSize]);

    const isDark = theme === 'dark';

    const pillBtn = (active: boolean): CSSProperties => ({
        padding: '4px 10px',
        borderRadius: 6,
        border: active ? '1px solid #38bdf8' : '1px solid #334155',
        backgroundColor: active ? '#0284c7' : '#1e293b',
        color: '#f8fafc',
        fontSize: 12,
        fontWeight: 600,
        cursor: 'pointer',
    });

    const svgWidth = 900;
    const svgHeight = 360;
    const padLeft = 14;
    const padRight = 76;
    const padTop = 18;
    const padBottom = 28;
    const plotW = svgWidth - padLeft - padRight;
    const plotH = svgHeight - padTop - padBottom;

    const renderChartContent = () => {
        if (timeframe === 'ticks' || effectiveMode === 'line') {
            const series =
                timeframe === 'ticks'
                    ? ticks.map(t => ({ epoch: t.epoch, value: t.quote }))
                    : candles.map(c => ({ epoch: c.epoch, value: c.close }));

            if (series.length < 2) {
                return (
                    <text
                        x={svgWidth / 2}
                        y={svgHeight / 2}
                        textAnchor='middle'
                        fill='#94a3b8'
                        fontSize='14'
                    >
                        {status === 'error' ? 'Feed interrupted — click Reconnect' : 'Loading Deriv live data...'}
                    </text>
                );
            }

            const values = series.map(p => p.value);
            const minV = Math.min(...values);
            const maxV = Math.max(...values);
            const span = maxV - minV || 1;

            const toX = (i: number) => padLeft + (i / Math.max(series.length - 1, 1)) * plotW;
            const toY = (v: number) => padTop + (1 - (v - minV) / span) * plotH;

            const pathD = series
                .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(2)} ${toY(p.value).toFixed(2)}`)
                .join(' ');

            const areaD = `${pathD} L ${toX(series.length - 1).toFixed(2)} ${(padTop + plotH).toFixed(
                2
            )} L ${toX(0).toFixed(2)} ${(padTop + plotH).toFixed(2)} Z`;

            const lastPt = series[series.length - 1];
            const lastY = toY(lastPt.value);
            const levels = [0, 0.25, 0.5, 0.75, 1];

            return (
                <>
                    <defs>
                        <linearGradient id='derivLineFill' x1='0' y1='0' x2='0' y2='1'>
                            <stop offset='0%' stopColor='#38bdf8' stopOpacity='0.28' />
                            <stop offset='100%' stopColor='#38bdf8' stopOpacity='0.01' />
                        </linearGradient>
                    </defs>
                    {levels.map(ratio => {
                        const y = padTop + ratio * plotH;
                        const priceVal = maxV - ratio * span;
                        return (
                            <g key={ratio}>
                                <line
                                    x1={padLeft}
                                    y1={y}
                                    x2={padLeft + plotW}
                                    y2={y}
                                    stroke='rgba(148, 163, 184, 0.14)'
                                    strokeDasharray='3 3'
                                />
                                <text x={padLeft + plotW + 8} y={y + 4} fill='#94a3b8' fontSize='11'>
                                    {priceVal.toFixed(pipSize)}
                                </text>
                            </g>
                        );
                    })}
                    <path d={areaD} fill='url(#derivLineFill)' />
                    <path d={pathD} fill='none' stroke='#38bdf8' strokeWidth='2.2' />
                    <line
                        x1={padLeft}
                        y1={lastY}
                        x2={padLeft + plotW}
                        y2={lastY}
                        stroke='#38bdf8'
                        strokeDasharray='4 4'
                        opacity='0.65'
                    />
                    <rect
                        x={padLeft + plotW + 4}
                        y={lastY - 10}
                        width={padRight - 6}
                        height={20}
                        rx={4}
                        fill='#0284c7'
                    />
                    <text x={padLeft + plotW + 9} y={lastY + 4} fill='#ffffff' fontSize='11' fontWeight='700'>
                        {lastPt.value.toFixed(pipSize)}
                    </text>
                    <text x={padLeft} y={svgHeight - 8} fill='#94a3b8' fontSize='11'>
                        {formatClock(series[0].epoch)}
                    </text>
                    <text x={padLeft + plotW} y={svgHeight - 8} textAnchor='end' fill='#94a3b8' fontSize='11'>
                        {formatClock(lastPt.epoch)}
                    </text>
                </>
            );
        }

        if (candles.length === 0) {
            return (
                <text x={svgWidth / 2} y={svgHeight / 2} textAnchor='middle' fill='#94a3b8' fontSize='14'>
                    {status === 'error' ? 'Feed interrupted — click Reconnect' : 'Loading Deriv candle stream...'}
                </text>
            );
        }

        const lows = candles.map(c => c.low);
        const highs = candles.map(c => c.high);
        const minP = Math.min(...lows);
        const maxP = Math.max(...highs);
        const span = maxP - minP || 1;

        const step = plotW / candles.length;
        const bodyWidth = Math.max(2, Math.min(10, step * 0.65));
        const toY = (p: number) => padTop + (1 - (p - minP) / span) * plotH;

        const lastBar = candles[candles.length - 1];
        const lastY = toY(lastBar.close);
        const lastColor = lastBar.close >= lastBar.open ? '#16a34a' : '#ef4444';
        const levels = [0, 0.25, 0.5, 0.75, 1];

        return (
            <>
                {levels.map(ratio => {
                    const y = padTop + ratio * plotH;
                    const priceVal = maxP - ratio * span;
                    return (
                        <g key={ratio}>
                            <line
                                x1={padLeft}
                                y1={y}
                                x2={padLeft + plotW}
                                y2={y}
                                stroke='rgba(148, 163, 184, 0.14)'
                                strokeDasharray='3 3'
                            />
                            <text x={padLeft + plotW + 8} y={y + 4} fill='#94a3b8' fontSize='11'>
                                {priceVal.toFixed(pipSize)}
                            </text>
                        </g>
                    );
                })}

                {candles.map((bar, idx) => {
                    const cx = padLeft + idx * step + step / 2;
                    const openY = toY(bar.open);
                    const closeY = toY(bar.close);
                    const highY = toY(bar.high);
                    const lowY = toY(bar.low);
                    const bullish = bar.close >= bar.open;
                    const color = bullish ? '#16a34a' : '#ef4444';
                    const top = Math.min(openY, closeY);
                    const height = Math.max(1.5, Math.abs(closeY - openY));

                    return (
                        <g key={bar.epoch}>
                            <line x1={cx} y1={highY} x2={cx} y2={lowY} stroke={color} strokeWidth='1.2' />
                            <rect
                                x={cx - bodyWidth / 2}
                                y={top}
                                width={bodyWidth}
                                height={height}
                                fill={color}
                                rx={1}
                            />
                        </g>
                    );
                })}

                <line
                    x1={padLeft}
                    y1={lastY}
                    x2={padLeft + plotW}
                    y2={lastY}
                    stroke={lastColor}
                    strokeDasharray='4 4'
                    opacity='0.75'
                />
                <rect
                    x={padLeft + plotW + 4}
                    y={lastY - 10}
                    width={padRight - 6}
                    height={20}
                    rx={4}
                    fill={lastColor}
                />
                <text x={padLeft + plotW + 9} y={lastY + 4} fill='#ffffff' fontSize='11' fontWeight='700'>
                    {lastBar.close.toFixed(pipSize)}
                </text>
                <text x={padLeft} y={svgHeight - 8} fill='#94a3b8' fontSize='11'>
                    {formatClock(candles[0].epoch)}
                </text>
                <text x={padLeft + plotW} y={svgHeight - 8} textAnchor='end' fill='#94a3b8' fontSize='11'>
                    {formatClock(lastBar.epoch)}
                </text>
            </>
        );
    };

    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                minHeight: '520px',
                backgroundColor: isDark ? '#0b1020' : '#ffffff',
                color: isDark ? '#f8fafc' : '#0f172a',
                borderRadius: '10px',
                overflow: 'hidden',
                border: '1px solid rgba(148, 163, 184, 0.2)',
            }}
        >
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    flexWrap: 'wrap',
                    padding: '10px 14px',
                    backgroundColor: isDark ? '#11182c' : '#f8fafc',
                    borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
                }}
            >
                <select
                    aria-label='Select Deriv market'
                    value={selectedSymbol}
                    onChange={e => setSelectedSymbol(e.target.value)}
                    style={{
                        backgroundColor: isDark ? '#1e293b' : '#ffffff',
                        color: isDark ? '#f8fafc' : '#0f172a',
                        border: '1px solid #475569',
                        borderRadius: '6px',
                        padding: '6px 10px',
                        fontSize: '12px',
                        fontWeight: 600,
                    }}
                >
                    {DERIV_MARKETS.map(m => (
                        <option key={m.symbol} value={m.symbol}>
                            {m.label}
                        </option>
                    ))}
                </select>

                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {TIMEFRAMES.map(tf => (
                        <button
                            key={tf.key}
                            type='button'
                            style={pillBtn(timeframe === tf.key)}
                            onClick={() => setTimeframe(tf.key)}
                        >
                            {tf.label}
                        </button>
                    ))}
                </div>

                {timeframe !== 'ticks' && (
                    <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                            type='button'
                            style={pillBtn(effectiveMode === 'candles')}
                            onClick={() => setChartMode('candles')}
                        >
                            Candles
                        </button>
                        <button
                            type='button'
                            style={pillBtn(effectiveMode === 'line')}
                            onClick={() => setChartMode('line')}
                        >
                            Line
                        </button>
                    </div>
                )}

                <div
                    style={{
                        marginLeft: 'auto',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        fontSize: '12px',
                    }}
                >
                    <span
                        style={{
                            fontWeight: 800,
                            fontSize: '15px',
                            color: latestSummary.isUp ? '#22c55e' : '#ef4444',
                        }}
                    >
                        {latestSummary.priceText}
                    </span>
                    <span style={{ color: '#94a3b8' }}>
                        Digit: <strong style={{ color: '#38bdf8' }}>{latestSummary.digitText}</strong>
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#94a3b8' }}>
                        <span
                            style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                backgroundColor:
                                    status === 'live' ? '#22c55e' : status === 'connecting' ? '#f59e0b' : '#ef4444',
                            }}
                        />
                        {status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting' : 'Offline'}
                    </span>
                    <button type='button' style={pillBtn(false)} onClick={reconnect}>
                        Reconnect
                    </button>
                </div>
            </div>

            <div style={{ flex: 1, minHeight: '420px', padding: '8px', display: 'flex', alignItems: 'stretch' }}>
                <svg
                    viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                    preserveAspectRatio='none'
                    style={{ width: '100%', height: '100%', minHeight: '400px', display: 'block' }}
                >
                    {renderChartContent()}
                </svg>
            </div>
        </div>
    );
};

export default TradingViewComponent;
export { TradingViewComponent as TradingViewChart };

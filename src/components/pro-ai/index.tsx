// @ts-nocheck
import React, { useEffect, useRef, useState } from 'react';
import { executeTradeViaNormalBot } from '../../services/masiaiBotExecutionBridge';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';
const SLOW_COOLDOWN_MS = 4000;

interface ProStrategy {
    id: string;
    name: string;
    subtitle: string;
    contractType: 'DIGITOVER' | 'DIGITUNDER';
    barrier: number;
    streakTarget: number;
    predicate: (lastDigit: number) => boolean;
}

const PRO_STRATEGIES: ProStrategy[] = [
    {
        id: 'over-1-pro',
        name: 'Over 1 Pro',
        subtitle: 'Waits for 3 digits at or below 1',
        contractType: 'DIGITOVER',
        barrier: 1,
        streakTarget: 3,
        predicate: d => d <= 1,
    },
    {
        id: 'under-8-pro',
        name: 'Under 8 Pro',
        subtitle: 'Waits for 3 digits at or above 8',
        contractType: 'DIGITUNDER',
        barrier: 8,
        streakTarget: 3,
        predicate: d => d >= 8,
    },
    {
        id: 'over-2-pro',
        name: 'Over 2 Pro',
        subtitle: 'Waits for 4 digits at or below 2',
        contractType: 'DIGITOVER',
        barrier: 2,
        streakTarget: 4,
        predicate: d => d <= 2,
    },
    {
        id: 'under-7-pro',
        name: 'Under 7 Pro',
        subtitle: 'Waits for 4 digits at or above 7',
        contractType: 'DIGITUNDER',
        barrier: 7,
        streakTarget: 4,
        predicate: d => d >= 7,
    },
    {
        id: 'over-3-pro',
        name: 'Over 3 Pro',
        subtitle: 'Waits for 5 digits at or below 3',
        contractType: 'DIGITOVER',
        barrier: 3,
        streakTarget: 5,
        predicate: d => d <= 3,
    },
    {
        id: 'under-6-pro',
        name: 'Under 6 Pro',
        subtitle: 'Waits for 5 digits at or above 6',
        contractType: 'DIGITUNDER',
        barrier: 6,
        streakTarget: 5,
        predicate: d => d >= 6,
    },
];

const MARKET_GROUPS = {
    vol: {
        label: 'Volatility Indices only',
        symbols: ['R_10', 'R_25', 'R_50', 'R_75', 'R_100'],
    },
    vol1s: {
        label: 'Volatility (1s) Indices only',
        symbols: ['1HZ10V', '1HZ25V', '1HZ50V', '1HZ75V', '1HZ100V'],
    },
    all: {
        label: 'All volatility markets',
        symbols: ['R_10', 'R_25', 'R_50', 'R_75', 'R_100', '1HZ10V', '1HZ25V', '1HZ50V', '1HZ75V', '1HZ100V'],
    },
};

const MARKET_NAMES = {
    R_10: 'Volatility 10',
    R_25: 'Volatility 25',
    R_50: 'Volatility 50',
    R_75: 'Volatility 75',
    R_100: 'Volatility 100',
    '1HZ10V': 'Volatility 10 (1s)',
    '1HZ25V': 'Volatility 25 (1s)',
    '1HZ50V': 'Volatility 50 (1s)',
    '1HZ75V': 'Volatility 75 (1s)',
    '1HZ100V': 'Volatility 100 (1s)',
};

const inputStyle = {
    width: '100%',
    background: '#061230',
    border: '1px solid #1a3566',
    borderRadius: 8,
    color: '#ffffff',
    padding: '12px 14px',
    fontSize: 15,
    fontWeight: 600,
    outline: 'none',
};

const Field = ({ label, children }) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#9fb4d6' }}>
        {label}
        {children}
    </label>
);

const StatBox = ({ label, value, color }) => (
    <div
        style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: '#061230',
            border: '1px solid #132a52',
            borderRadius: 8,
            padding: '10px 14px',
            fontSize: 12,
            color: '#7f93b5',
        }}
    >
        <span>{label}</span>
        <strong style={{ fontSize: 15, color: color || '#ffffff' }}>{value}</strong>
    </div>
);

export const ProAI: React.FC = () => {
    const [activeStrategy, setActiveStrategy] = useState<ProStrategy | null>(null);
    const [stake, setStake] = useState<number>(1);
    const [trades, setTrades] = useState<number>(5);
    const [groupKey, setGroupKey] = useState<string>('vol');
    const [digitsToCheck, setDigitsToCheck] = useState<number>(4);
    const [martingale, setMartingale] = useState<number>(1);
    const [mode, setMode] = useState<string>('fast');
    const [running, setRunning] = useState<boolean>(false);
    const [stats, setStats] = useState({ feeds: 0, matches: 0, sent: 0, errors: 0 });
    const [feed, setFeed] = useState({});
    const [log, setLog] = useState<string>('Choose your settings, then start scanning.');

    const settingsRef = useRef({});
    settingsRef.current = { strategy: activeStrategy, stake, trades, digitsToCheck, martingale, mode };

    const statsRef = useRef({ feeds: 0, matches: 0, sent: 0, errors: 0 });
    const streakRef = useRef({});
    const digitsRef = useRef({});
    const pipRef = useRef({});
    const executingRef = useRef<boolean>(false);
    const lastTradeAtRef = useRef<number>(0);

    const openStrategy = (strategy: ProStrategy) => {
        setRunning(false);
        setActiveStrategy(strategy);
        setDigitsToCheck(strategy.streakTarget);
        setFeed({});
        setStats({ feeds: 0, matches: 0, sent: 0, errors: 0 });
        setLog('Choose your settings, then start scanning.');
    };

    const startScanning = () => {
        statsRef.current = { feeds: 0, matches: 0, sent: 0, errors: 0 };
        streakRef.current = {};
        digitsRef.current = {};
        executingRef.current = false;
        lastTickReset();
        setStats({ ...statsRef.current });
        setFeed({});
        setLog('Scanner started. Watching markets for your pattern...');
        setRunning(true);
    };

    const lastTickReset = () => {
        lastTradeAtRef.current = 0;
    };

    const stopScanning = () => {
        setRunning(false);
        setLog('Scanner stopped.');
    };

    useEffect(() => {
        if (!running) return undefined;
        let alive = true;
        let retryTimer;
        let ws;
        const symbols = MARKET_GROUPS[groupKey].symbols;

        const connect = () => {
            ws = new WebSocket(WS_URL);

            ws.onopen = () => {
                symbols.forEach(symbol => {
                    ws.send(
                        JSON.stringify({
                            ticks_history: symbol,
                            end: 'latest',
                            count: 1,
                            style: 'ticks',
                            subscribe: 1,
                        })
                    );
                });
            };

            ws.onmessage = async event => {
                if (!alive) return;
                try {
                    const data = JSON.parse(event.data);
                    if (data.error) return;

                    if (data.msg_type === 'history' && data.echo_req && data.echo_req.ticks_history) {
                        if (typeof data.pip_size === 'number') {
                            pipRef.current[data.echo_req.ticks_history] = data.pip_size;
                        }
                        return;
                    }

                    if (data.msg_type !== 'tick' || !data.tick) return;

                    const s = settingsRef.current;
                    if (!s.strategy) return;

                    const tick = data.tick;
                    const symbol = tick.symbol;
                    const pip =
                        typeof tick.pip_size === 'number' ? tick.pip_size : pipRef.current[symbol] !== undefined ? pipRef.current[symbol] : 2;
                    const digit = Number(Number(tick.quote).toFixed(pip).slice(-1));
                    const matched = s.strategy.predicate(digit);

                    const prevCount = streakRef.current[symbol] || 0;
                    const count = matched ? prevCount + 1 : 0;
                    streakRef.current[symbol] = count;

                    const prevDigits = digitsRef.current[symbol] || [];
                    digitsRef.current[symbol] = [...prevDigits, digit].slice(-10);

                    statsRef.current.feeds += 1;

                    setFeed({
                        ...Object.keys(digitsRef.current).reduce((acc, key) => {
                            acc[key] = {
                                digits: digitsRef.current[key],
                                count: streakRef.current[key] || 0,
                            };
                            return acc;
                        }, {}),
                    });
                    setStats({ ...statsRef.current });

                    const needed = Math.max(1, s.digitsToCheck);
                    const tradesLeft = statsRef.current.sent < s.trades;
                    const slowBlocked = s.mode === 'slow' && Date.now() - lastTradeAtRef.current < SLOW_COOLDOWN_MS;

                    if (count >= needed && tradesLeft && !executingRef.current && !slowBlocked) {
                        executingRef.current = true;
                        statsRef.current.matches += 1;
                        setLog('Match on ' + (MARKET_NAMES[symbol] || symbol) + ' - sending trade to the bot...');
                        setStats({ ...statsRef.current });

                        try {
                            const res = await executeTradeViaNormalBot({
                                source: 'pro_ai',
                                symbol,
                                contractType: s.strategy.contractType,
                                barrier: s.strategy.barrier,
                                stake: s.stake,
                                duration: 1,
                                durationUnit: 't',
                                martingaleMultiplier: s.martingale,
                            });
                            statsRef.current.sent += 1;
                            if (!res || !res.ok) statsRef.current.errors += 1;
                            setLog(res && res.message ? res.message : 'Trade sent.');
                        } catch (err) {
                            statsRef.current.sent += 1;
                            statsRef.current.errors += 1;
                            setLog('Trade failed: ' + (err && err.message ? err.message : 'unknown error'));
                        }

                        streakRef.current[symbol] = 0;
                        lastTradeAtRef.current = Date.now();
                        executingRef.current = false;
                        setStats({ ...statsRef.current });

                        if (statsRef.current.sent >= s.trades) {
                            setRunning(false);
                            setLog('Finished: ' + s.trades + ' trade(s) sent.');
                        }
                    }
                } catch (e) {
                    executingRef.current = false;
                }
            };

            ws.onclose = () => {
                if (alive) retryTimer = setTimeout(connect, 2000);
            };
        };

        connect();

        return () => {
            alive = false;
            clearTimeout(retryTimer);
            try {
                if (ws) ws.close();
            } catch (e) {
                // ignore
            }
        };
    }, [running, groupKey]);

    const entryText = activeStrategy
        ? 'Entry: last ' +
          digitsToCheck +
          ' digit' +
          (digitsToCheck > 1 ? 's' : '') +
          (activeStrategy.contractType === 'DIGITOVER' ? ' \u2264 ' : ' \u2265 ') +
          activeStrategy.barrier
        : '';

    const shell = {
        padding: 16,
        maxWidth: '100%',
        color: '#ffffff',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        background: 'linear-gradient(160deg, #030b1c 0%, #07162f 100%)',
        minHeight: '100%',
    };

    // ---------- STRATEGY LIST ----------
    if (!activeStrategy) {
        return (
            <div style={shell}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: '#38bdf8' }}>
                    AUTOMATED DIGIT ENTRIES
                </div>
                <h2 style={{ margin: '6px 0 4px', fontSize: 34, fontWeight: 800 }}>Pro AI</h2>
                <p style={{ margin: '0 0 18px', color: '#9fb4d6', fontSize: 14 }}>
                    Select a strategy, configure the scan, and let it watch every matching volatility market.
                </p>

                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                        gap: 14,
                    }}
                >
                    {PRO_STRATEGIES.map(strategy => (
                        <div
                            key={strategy.id}
                            style={{
                                background: 'linear-gradient(135deg, #0a1d40 0%, #071530 100%)',
                                border: '1px solid #1a3566',
                                borderRadius: 12,
                                padding: 16,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 14,
                            }}
                        >
                            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                                <div
                                    style={{
                                        width: 46,
                                        height: 46,
                                        borderRadius: 10,
                                        flexShrink: 0,
                                        background: 'linear-gradient(135deg, #6366f1 0%, #ec4899 100%)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontWeight: 800,
                                        fontSize: 15,
                                    }}
                                >
                                    AI
                                </div>
                                <div>
                                    <div style={{ fontWeight: 700, fontSize: 18 }}>{strategy.name}</div>
                                    <div style={{ color: '#94a3b8', fontSize: 13, marginTop: 2 }}>{strategy.subtitle}</div>
                                </div>
                            </div>
                            <button
                                type='button'
                                onClick={() => openStrategy(strategy)}
                                style={{
                                    alignSelf: 'flex-end',
                                    background: 'transparent',
                                    border: 'none',
                                    color: '#38bdf8',
                                    fontWeight: 800,
                                    fontSize: 12,
                                    letterSpacing: '0.08em',
                                    cursor: 'pointer',
                                }}
                            >
                                OPEN
                            </button>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    // ---------- STRATEGY SETTINGS + SCANNER ----------
    const marketList = MARKET_GROUPS[groupKey].symbols;

    return (
        <div style={shell}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <button
                    type='button'
                    onClick={() => {
                        setRunning(false);
                        setActiveStrategy(null);
                    }}
                    style={{
                        background: '#0a1d40',
                        border: '1px solid #1a3566',
                        color: '#ffffff',
                        borderRadius: 8,
                        padding: '8px 16px',
                        fontWeight: 600,
                        cursor: 'pointer',
                    }}
                >
                    {'\u2190'} Back
                </button>
                <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: '#38bdf8' }}>PRO AI BOT</div>
                    <div style={{ fontSize: 30, fontWeight: 800 }}>{activeStrategy.name}</div>
                </div>
            </div>

            <div
                style={{
                    marginTop: 14,
                    background: 'linear-gradient(135deg, #07162f 0%, #040d22 100%)',
                    border: '1px solid #1a3566',
                    borderRadius: 14,
                    padding: 16,
                }}
            >
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                        gap: 16,
                    }}
                >
                    {/* Settings */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignContent: 'start' }}>
                        <Field label='Stake'>
                            <input
                                type='number'
                                min={0.35}
                                step={0.1}
                                value={stake}
                                disabled={running}
                                onChange={e => setStake(Number(e.target.value) || 0)}
                                style={inputStyle}
                            />
                        </Field>
                        <Field label='No. of trades'>
                            <input
                                type='number'
                                min={1}
                                step={1}
                                value={trades}
                                disabled={running}
                                onChange={e => setTrades(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                                style={inputStyle}
                            />
                        </Field>
                        <Field label='Markets'>
                            <select
                                value={groupKey}
                                disabled={running}
                                onChange={e => setGroupKey(e.target.value)}
                                style={inputStyle}
                            >
                                {Object.keys(MARKET_GROUPS).map(key => (
                                    <option key={key} value={key}>
                                        {MARKET_GROUPS[key].label}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label='Digits to check'>
                            <input
                                type='number'
                                min={1}
                                max={10}
                                step={1}
                                value={digitsToCheck}
                                disabled={running}
                                onChange={e =>
                                    setDigitsToCheck(Math.min(10, Math.max(1, Math.floor(Number(e.target.value) || 1))))
                                }
                                style={inputStyle}
                            />
                        </Field>
                        <Field label='Martingale (x)'>
                            <input
                                type='number'
                                min={1}
                                step={0.1}
                                value={martingale}
                                disabled={running}
                                onChange={e => setMartingale(Math.max(1, Number(e.target.value) || 1))}
                                style={inputStyle}
                            />
                        </Field>
                        <Field label='Execution'>
                            <div style={{ display: 'flex', gap: 6 }}>
                                {['fast', 'slow'].map(m => (
                                    <button
                                        key={m}
                                        type='button'
                                        onClick={() => setMode(m)}
                                        style={{
                                            flex: 1,
                                            padding: '12px 0',
                                            borderRadius: 8,
                                            border: '1px solid ' + (mode === m ? '#14b8a6' : '#1a3566'),
                                            background: mode === m ? '#0f766e' : '#061230',
                                            color: '#ffffff',
                                            fontWeight: 800,
                                            fontSize: 12,
                                            letterSpacing: '0.06em',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {m.toUpperCase()}
                                    </button>
                                ))}
                            </div>
                        </Field>
                    </div>

                    {/* Status panel */}
                    <div
                        style={{
                            background: '#061230',
                            border: '1px solid #132a52',
                            borderRadius: 12,
                            padding: 16,
                            display: 'flex',
                            gap: 14,
                            alignItems: 'center',
                        }}
                    >
                        <div
                            style={{
                                width: 64,
                                height: 64,
                                borderRadius: '50%',
                                flexShrink: 0,
                                border: '2px solid ' + (running ? '#22c55e' : '#1d4ed8'),
                                boxShadow: running ? '0 0 18px rgba(34,197,94,0.55)' : 'none',
                                background: 'radial-gradient(circle, #0b2a5e 0%, #061230 70%)',
                            }}
                        />
                        <div>
                            <div style={{ fontSize: 18, fontWeight: 800 }}>
                                {running ? 'Scanner running' : 'Scanner stopped'}
                            </div>
                            <div style={{ fontSize: 13, color: '#9fb4d6', marginTop: 4 }}>{log}</div>
                        </div>
                    </div>
                </div>

                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                        gap: 10,
                        marginTop: 14,
                    }}
                >
                    <StatBox label='Feeds' value={stats.feeds} />
                    <StatBox label='Matches' value={stats.matches} color='#22c55e' />
                    <StatBox label='Trades sent' value={stats.sent} color='#38bdf8' />
                    <StatBox label='Errors' value={stats.errors} color={stats.errors > 0 ? '#ef4444' : '#ffffff'} />
                </div>

                <button
                    type='button'
                    onClick={running ? stopScanning : startScanning}
                    style={{
                        width: '100%',
                        marginTop: 14,
                        padding: '16px 0',
                        borderRadius: 10,
                        border: 'none',
                        background: running ? '#dc2626' : 'linear-gradient(90deg, #2563eb 0%, #3b82f6 100%)',
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: 16,
                        cursor: 'pointer',
                    }}
                >
                    {running ? 'Stop scanning' : 'Start scanning'}
                </button>
            </div>

            {/* Live pattern feed */}
            <div
                style={{
                    marginTop: 14,
                    background: 'linear-gradient(135deg, #07162f 0%, #040d22 100%)',
                    border: '1px solid #1a3566',
                    borderRadius: 14,
                    padding: 16,
                }}
            >
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: '#38bdf8' }}>
                    LIVE PATTERN FEED
                </div>
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        marginTop: 6,
                    }}
                >
                    <div style={{ fontSize: 22, fontWeight: 800 }}>Scanned markets</div>
                    <div
                        style={{
                            background: '#0a1d40',
                            border: '1px solid #1a3566',
                            borderRadius: 999,
                            padding: '4px 12px',
                            fontSize: 12,
                            color: '#cbd5e1',
                        }}
                    >
                        {entryText}
                    </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                    {marketList.map(symbol => {
                        const row = feed[symbol] || { digits: [], count: 0 };
                        const hit = row.count >= digitsToCheck;
                        return (
                            <div
                                key={symbol}
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: 8,
                                    background: hit ? '#0b2a2a' : '#061230',
                                    border: '1px solid ' + (hit ? '#22c55e' : '#132a52'),
                                    borderRadius: 8,
                                    padding: '10px 12px',
                                }}
                            >
                                <div style={{ fontWeight: 700, fontSize: 14 }}>{MARKET_NAMES[symbol] || symbol}</div>
                                <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                                    {row.digits.length === 0 && (
                                        <span style={{ fontSize: 12, color: '#64748b' }}>waiting for ticks</span>
                                    )}
                                    {row.digits.map((d, i) => (
                                        <span
                                            key={i}
                                            style={{
                                                width: 22,
                                                height: 22,
                                                borderRadius: '50%',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                fontSize: 11,
                                                fontWeight: 700,
                                                background: activeStrategy.predicate(d) ? '#16a34a' : '#1e293b',
                                                color: '#ffffff',
                                            }}
                                        >
                                            {d}
                                        </span>
                                    ))}
                                    <span style={{ fontSize: 12, color: '#9fb4d6', marginLeft: 6 }}>
                                        {row.count}/{digitsToCheck}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default ProAI;

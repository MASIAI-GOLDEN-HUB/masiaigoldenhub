import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type TradeType = 'Even/Odd' | 'Over/Under' | 'Matches/Differs' | 'Rise/Fall';

interface TickSample {
    quote: number;
    lastDigit: number;
    epoch: number;
}

interface BulkLogItem {
    id: number;
    status: 'SUCCESS' | 'ERROR';
    message: string;
}

const MARKETS: { label: string; symbol: string; decimals: number }[] = [
    { label: 'Volatility 100 Index', symbol: 'R_100', decimals: 2 },
    { label: 'Volatility 75 Index', symbol: 'R_75', decimals: 2 },
    { label: 'Volatility 50 Index', symbol: 'R_50', decimals: 2 },
    { label: 'Volatility 25 Index', symbol: 'R_25', decimals: 2 },
    { label: 'Volatility 10 Index', symbol: 'R_10', decimals: 2 },
    { label: 'Volatility 100 (1s) Index', symbol: '1HZ100V', decimals: 2 },
    { label: 'Volatility 75 (1s) Index', symbol: '1HZ75V', decimals: 2 },
    { label: 'Volatility 50 (1s) Index', symbol: '1HZ50V', decimals: 2 },
    { label: 'Volatility 25 (1s) Index', symbol: '1HZ25V', decimals: 2 },
    { label: 'Volatility 10 (1s) Index', symbol: '1HZ10V', decimals: 2 },
];

const TRADE_TYPES: TradeType[] = ['Even/Odd', 'Over/Under', 'Matches/Differs', 'Rise/Fall'];

const extractLastDigit = (quote: number, decimals: number): number => {
    const fixed = Number(quote).toFixed(decimals);
    const digitsOnly = fixed.replace(/\D/g, '');
    return Number(digitsOnly.slice(-1) || 0);
};

const getDerivToken = (): string | null => {
    try {
        const directKeys = ['authToken', 'deriv_token', 'token'];
        for (const k of directKeys) {
            const val = localStorage.getItem(k);
            if (val && val.length > 12 && !val.startsWith('{')) {
                return val;
            }
        }
        const accountsRaw = localStorage.getItem('client.accounts');
        const activeLoginId = localStorage.getItem('active_loginid');
        if (accountsRaw && activeLoginId) {
            const parsed = JSON.parse(accountsRaw) as Record<string, { token?: string }>;
            if (parsed[activeLoginId]?.token) {
                return parsed[activeLoginId].token || null;
            }
        }
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i) || '';
            const val = localStorage.getItem(key) || '';
            if (key.toLowerCase().includes('token') && val.length > 12 && !val.startsWith('{')) {
                return val;
            }
        }
    } catch {
        // Ignore storage errors
    }
    return null;
};

const BulkTrader: React.FC = () => {
    const [symbol, setSymbol] = useState<string>('R_100');
    const [tradeType, setTradeType] = useState<TradeType>('Even/Odd');
    const [tickCountHistory, setTickCountHistory] = useState<number>(1000);
    const [ticksDuration, setTicksDuration] = useState<number>(1);
    const [stake, setStake] = useState<string>('0.5');
    const [numTrades, setNumTrades] = useState<number>(1);
    const [barrierDigit, setBarrierDigit] = useState<number>(4);
    const [fastMode, setFastMode] = useState<boolean>(true);
    const [showDisclaimer, setShowDisclaimer] = useState<boolean>(false);
    const [streamNonce, setStreamNonce] = useState<number>(0);

    const [currentTick, setCurrentTick] = useState<number | null>(null);
    const [tickHistory, setTickHistory] = useState<TickSample[]>([]);
    const [feedStatus, setFeedStatus] = useState<string>('Connecting to Deriv live ticks...');
    const [isRunning, setIsRunning] = useState<boolean>(false);
    const [logs, setLogs] = useState<BulkLogItem[]>([]);

    const wsRef = useRef<WebSocket | null>(null);
    const stopRequestedRef = useRef<boolean>(false);

    const selectedMarket = useMemo(
        () => MARKETS.find(m => m.symbol === symbol) || MARKETS[0],
        [symbol]
    );

    // Unlock scrolling across html, body, and app root containers
    useEffect(() => {
        const unlockScroll = () => {
            document.documentElement.style.overflowY = 'auto';
            document.documentElement.style.height = 'auto';
            document.body.style.overflowY = 'auto';
            document.body.style.height = 'auto';
            document.body.style.position = 'static';

            const ids = ['root', 'app', '__next'];
            for (const id of ids) {
                const el = document.getElementById(id);
                if (el) {
                    el.style.overflowY = 'auto';
                    el.style.height = 'auto';
                    el.style.minHeight = '100vh';
                }
            }
        };
        unlockScroll();
    }, []);

    const reconnectStream = useCallback(() => {
        setStreamNonce(n => n + 1);
    }, []);

    // Live Deriv WebSocket v3 tick stream using numeric app_id=1089
    useEffect(() => {
        let isDisposed = false;
        let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
        let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
        const appId = '1089';
        const count = Math.max(50, Math.min(5000, Number(tickCountHistory) || 1000));

        const connect = () => {
            if (isDisposed) return;
            setFeedStatus('Connecting to Deriv live ticks...');

            const ws = new WebSocket(`wss://ws.derivws.com/websockets/v3?app_id=${appId}`);
            wsRef.current = ws;

            ws.onopen = () => {
                if (isDisposed) {
                    ws.close();
                    return;
                }
                setFeedStatus(`Subscribing to ${selectedMarket.label}...`);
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

                heartbeatTimer = setInterval(() => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ ping: 1 }));
                    }
                }, 25000);
            };

            ws.onmessage = event => {
                if (isDisposed) return;
                try {
                    const data = JSON.parse(event.data);
                    if (data.error) {
                        setFeedStatus(`Deriv error: ${data.error.message || data.error.code || 'Rejected'}`);
                        return;
                    }
                    if (data.msg_type === 'history' && data.history?.prices && data.history?.times) {
                        const samples: TickSample[] = data.history.prices.map((p: number, idx: number) => ({
                            quote: Number(p),
                            lastDigit: extractLastDigit(Number(p), selectedMarket.decimals),
                            epoch: Number(data.history.times[idx] || Date.now() / 1000),
                        }));
                        setTickHistory(samples.slice(-count));
                        if (samples.length > 0) {
                            setCurrentTick(samples[samples.length - 1].quote);
                        }
                        setFeedStatus(`Live (${Math.min(samples.length, count)} ticks) • ${selectedMarket.label}`);
                    } else if (data.msg_type === 'tick' && data.tick) {
                        const quote = Number(data.tick.quote);
                        if (!Number.isNaN(quote)) {
                            const sample: TickSample = {
                                quote,
                                lastDigit: extractLastDigit(quote, selectedMarket.decimals),
                                epoch: Number(data.tick.epoch || Date.now() / 1000),
                            };
                            setCurrentTick(quote);
                            setTickHistory(prev => [...prev.slice(-(count - 1)), sample]);
                            setFeedStatus(`Live • ${selectedMarket.label}`);
                        }
                    }
                } catch {
                    // Ignore non-JSON frames
                }
            };

            ws.onerror = () => {
                if (!isDisposed) {
                    setFeedStatus('Connection error — retrying...');
                }
            };

            ws.onclose = () => {
                if (heartbeatTimer) {
                    clearInterval(heartbeatTimer);
                    heartbeatTimer = null;
                }
                if (!isDisposed) {
                    setFeedStatus('Disconnected — reconnecting...');
                    reconnectTimer = setTimeout(connect, 2000);
                }
            };
        };

        connect();

        return () => {
            isDisposed = true;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            if (heartbeatTimer) clearInterval(heartbeatTimer);
            if (
                wsRef.current &&
                (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)
            ) {
                wsRef.current.close();
            }
        };
    }, [symbol, tickCountHistory, selectedMarket.decimals, selectedMarket.label, streamNonce]);

    const digitStats = useMemo(() => {
        const counts = Array.from({ length: 10 }, () => 0);
        for (const item of tickHistory) {
            counts[item.lastDigit] = (counts[item.lastDigit] || 0) + 1;
        }
        const total = tickHistory.length || 1;
        return counts.map((c, digit) => ({
            digit,
            count: c,
            pct: tickHistory.length > 0 ? ((c / total) * 100).toFixed(2) : '0.00',
        }));
    }, [tickHistory]);

    const recentEvenOdd = useMemo(() => {
        return tickHistory.slice(-10).map(t => (t.lastDigit % 2 === 0 ? 'E' : 'O'));
    }, [tickHistory]);

    const executeBulkOrders = async (overrideContractType?: string) => {
        if (isRunning) {
            stopRequestedRef.current = true;
            setIsRunning(false);
            return;
        }

        const totalOrders = Math.max(1, Math.min(100, Number(numTrades) || 1));
        const stakeNum = parseFloat(stake);
        if (Number.isNaN(stakeNum) || stakeNum <= 0) {
            setLogs(prev => [
                { id: Date.now(), status: 'ERROR', message: 'Enter a valid positive stake amount.' },
                ...prev,
            ]);
            return;
        }

        const token = getDerivToken();
        if (!token) {
            setLogs(prev => [
                {
                    id: Date.now(),
                    status: 'ERROR',
                    message: 'Log in to your Deriv account on this site first so your trading token is active.',
                },
                ...prev,
            ]);
            return;
        }

        stopRequestedRef.current = false;
        setIsRunning(true);
        setLogs([]);

        const tradeWs = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');

        await new Promise<void>(resolve => {
            tradeWs.onopen = () => {
                tradeWs.send(JSON.stringify({ authorize: token }));
                resolve();
            };
            tradeWs.onerror = () => resolve();
        });

        const defaultContract =
            tradeType === 'Even/Odd'
                ? 'DIGITEVEN'
                : tradeType === 'Over/Under'
                  ? 'DIGITOVER'
                  : tradeType === 'Matches/Differs'
                    ? 'DIGITDIFF'
                    : 'CALL';
        const contractType = overrideContractType || defaultContract;
        const needsBarrier =
            contractType === 'DIGITOVER' ||
            contractType === 'DIGITUNDER' ||
            contractType === 'DIGITMATCH' ||
            contractType === 'DIGITDIFF';

        for (let i = 1; i <= totalOrders; i++) {
            if (stopRequestedRef.current) break;

            const proposalPayload: Record<string, unknown> = {
                proposal: 1,
                amount: stakeNum,
                basis: 'stake',
                contract_type: contractType,
                currency: 'USD',
                duration: Math.max(1, Math.min(10, Number(ticksDuration) || 1)),
                duration_unit: 't',
                symbol,
            };
            if (needsBarrier) {
                proposalPayload.barrier = String(barrierDigit);
            }

            try {
                const proposalResp = await new Promise<Record<string, unknown>>((resolve, reject) => {
                    const handler = (ev: MessageEvent) => {
                        const msg = JSON.parse(ev.data);
                        if (msg.error) {
                            tradeWs.removeEventListener('message', handler);
                            reject(new Error(msg.error.message || 'Proposal failed'));
                        } else if (msg.msg_type === 'proposal' && msg.proposal?.id) {
                            tradeWs.removeEventListener('message', handler);
                            resolve(msg);
                        }
                    };
                    tradeWs.addEventListener('message', handler);
                    tradeWs.send(JSON.stringify(proposalPayload));
                });

                const proposalId = (proposalResp.proposal as { id: string }).id;

                const buyResp = await new Promise<Record<string, unknown>>((resolve, reject) => {
                    const handler = (ev: MessageEvent) => {
                        const msg = JSON.parse(ev.data);
                        if (msg.error) {
                            tradeWs.removeEventListener('message', handler);
                            reject(new Error(msg.error.message || 'Buy failed'));
                        } else if (msg.msg_type === 'buy' && msg.buy) {
                            tradeWs.removeEventListener('message', handler);
                            resolve(msg);
                        }
                    };
                    tradeWs.addEventListener('message', handler);
                    tradeWs.send(JSON.stringify({ buy: proposalId, price: stakeNum }));
                });

                const buyInfo = buyResp.buy as { contract_id?: number };
                setLogs(prev => [
                    {
                        id: Date.now() + i,
                        status: 'SUCCESS',
                        message: `#${i}/${totalOrders} Contract ${buyInfo.contract_id || ''} placed (${contractType}, $${stakeNum})`,
                    },
                    ...prev,
                ]);
            } catch (err) {
                const msg = err instanceof Error ? err.message : 'Order error';
                setLogs(prev => [
                    { id: Date.now() + i, status: 'ERROR', message: `#${i}/${totalOrders} ${msg}` },
                    ...prev,
                ]);
            }

            if (!stopRequestedRef.current && i < totalOrders) {
                await new Promise(r => setTimeout(r, fastMode ? 250 : 900));
            }
        }

        if (tradeWs.readyState === WebSocket.OPEN) {
            tradeWs.close();
        }
        setIsRunning(false);
    };

    const sideButtons = useMemo(() => {
        if (tradeType === 'Even/Odd') {
            return [
                { label: 'Even', contract: 'DIGITEVEN', bg: '#0d9488' },
                { label: 'Odd', contract: 'DIGITODD', bg: '#e11d48' },
            ];
        }
        if (tradeType === 'Over/Under') {
            return [
                { label: `Over ${barrierDigit}`, contract: 'DIGITOVER', bg: '#0d9488' },
                { label: `Under ${barrierDigit}`, contract: 'DIGITUNDER', bg: '#e11d48' },
            ];
        }
        if (tradeType === 'Matches/Differs') {
            return [
                { label: `Matches ${barrierDigit}`, contract: 'DIGITMATCH', bg: '#0d9488' },
                { label: `Differs ${barrierDigit}`, contract: 'DIGITDIFF', bg: '#e11d48' },
            ];
        }
        return [
            { label: 'Rise', contract: 'CALL', bg: '#0d9488' },
            { label: 'Fall', contract: 'PUT', bg: '#e11d48' },
        ];
    }, [tradeType, barrierDigit]);

    return (
        <div
            style={{
                width: '100%',
                minHeight: '100vh',
                overflowY: 'auto',
                padding: '16px 16px 140px',
                boxSizing: 'border-box',
            }}
        >
            <section
                aria-label='Bulk Trader'
                style={{
                    maxWidth: '1160px',
                    margin: '0 auto',
                    padding: '20px',
                    fontFamily: 'inherit',
                    color: '#0f172a',
                    backgroundColor: '#f8fafc',
                    borderRadius: '14px',
                    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.14)',
                }}
            >
                {/* MARKET & TRADE TYPE */}
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                        gap: '16px',
                        marginBottom: '16px',
                    }}
                >
                    <div>
                        <label
                            style={{
                                display: 'block',
                                fontSize: '11px',
                                fontWeight: 700,
                                letterSpacing: '0.05em',
                                color: '#64748b',
                                marginBottom: '6px',
                            }}
                        >
                            MARKET
                        </label>
                        <select
                            value={symbol}
                            onChange={e => setSymbol(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '10px 12px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#ffffff',
                                color: '#0f172a',
                                fontSize: '14px',
                                fontWeight: 600,
                            }}
                        >
                            {MARKETS.map(m => (
                                <option key={m.symbol} value={m.symbol}>
                                    {m.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label
                            style={{
                                display: 'block',
                                fontSize: '11px',
                                fontWeight: 700,
                                letterSpacing: '0.05em',
                                color: '#64748b',
                                marginBottom: '6px',
                            }}
                        >
                            TRADE TYPE
                        </label>
                        <select
                            value={tradeType}
                            onChange={e => setTradeType(e.target.value as TradeType)}
                            style={{
                                width: '100%',
                                padding: '10px 12px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#ffffff',
                                color: '#0f172a',
                                fontSize: '14px',
                                fontWeight: 600,
                            }}
                        >
                            {TRADE_TYPES.map(t => (
                                <option key={t} value={t}>
                                    {t}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* NUMBER OF TICKS */}
                <div style={{ marginBottom: '18px' }}>
                    <label
                        style={{
                            display: 'block',
                            textAlign: 'center',
                            fontSize: '11px',
                            fontWeight: 700,
                            letterSpacing: '0.05em',
                            color: '#64748b',
                            marginBottom: '6px',
                        }}
                    >
                        NUMBER OF TICKS
                    </label>
                    <input
                        type='number'
                        min={50}
                        max={5000}
                        value={tickCountHistory}
                        onChange={e => setTickCountHistory(Number(e.target.value) || 1000)}
                        style={{
                            width: '100%',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            backgroundColor: '#ffffff',
                            color: '#0f172a',
                            textAlign: 'center',
                            fontSize: '15px',
                            fontWeight: 700,
                            boxSizing: 'border-box',
                        }}
                    />
                </div>

                {/* CURRENT TICK */}
                <div style={{ textAlign: 'center', marginBottom: '20px' }}>
                    <div
                        style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            letterSpacing: '0.06em',
                            color: '#64748b',
                            marginBottom: '4px',
                        }}
                    >
                        CURRENT TICK
                    </div>
                    <div style={{ fontSize: '32px', fontWeight: 800, color: '#0284c7' }}>
                        {currentTick !== null ? currentTick.toFixed(selectedMarket.decimals) : '---'}
                    </div>
                    <div
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            fontSize: '12px',
                            color: '#475569',
                            marginTop: '4px',
                        }}
                    >
                        <span>{feedStatus}</span>
                        <button
                            type='button'
                            onClick={reconnectStream}
                            style={{
                                padding: '2px 8px',
                                borderRadius: '6px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#ffffff',
                                color: '#0284c7',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer',
                            }}
                        >
                            Reconnect
                        </button>
                    </div>
                </div>

                {/* 0 - 9 DIGIT DISTRIBUTION RINGS */}
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(74px, 1fr))',
                        gap: '12px',
                        marginBottom: '18px',
                    }}
                >
                    {digitStats.map(item => {
                        const latestDigit = tickHistory[tickHistory.length - 1]?.lastDigit;
                        const isLatest = latestDigit === item.digit;
                        return (
                            <div
                                key={item.digit}
                                style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: '6px',
                                }}
                            >
                                <div
                                    style={{
                                        width: '54px',
                                        height: '54px',
                                        borderRadius: '50%',
                                        border: isLatest ? '3px solid #0284c7' : '2px solid #cbd5e1',
                                        backgroundColor: isLatest ? '#e0f2fe' : '#ffffff',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: '16px',
                                        fontWeight: 800,
                                        color: '#0f172a',
                                    }}
                                >
                                    {item.digit}
                                </div>
                                <span style={{ fontSize: '11px', fontWeight: 600, color: '#475569' }}>
                                    {item.pct}%
                                </span>
                            </div>
                        );
                    })}
                </div>

                {/* EVEN / ODD BADGES */}
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'center',
                        gap: '8px',
                        marginBottom: '22px',
                    }}
                >
                    {recentEvenOdd.map((tag, idx) => (
                        <span
                            key={idx}
                            style={{
                                width: '26px',
                                height: '26px',
                                borderRadius: '6px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '11px',
                                fontWeight: 800,
                                color: '#ffffff',
                                backgroundColor: tag === 'E' ? '#16a34a' : '#dc2626',
                            }}
                        >
                            {tag}
                        </span>
                    ))}
                </div>

                {/* TICKS / STAKE / NO OF TRADES */}
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: '16px',
                        marginBottom: '18px',
                    }}
                >
                    <div>
                        <label
                            style={{
                                display: 'block',
                                textAlign: 'center',
                                fontSize: '11px',
                                fontWeight: 700,
                                color: '#64748b',
                                marginBottom: '6px',
                            }}
                        >
                            TICKS
                        </label>
                        <input
                            type='number'
                            min={1}
                            max={10}
                            value={ticksDuration}
                            onChange={e => setTicksDuration(Number(e.target.value) || 1)}
                            style={{
                                width: '100%',
                                padding: '10px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#ffffff',
                                color: '#0f172a',
                                textAlign: 'center',
                                fontWeight: 700,
                                boxSizing: 'border-box',
                            }}
                        />
                    </div>

                    <div>
                        <label
                            style={{
                                display: 'block',
                                textAlign: 'center',
                                fontSize: '11px',
                                fontWeight: 700,
                                color: '#64748b',
                                marginBottom: '6px',
                            }}
                        >
                            STAKE
                        </label>
                        <input
                            type='number'
                            step='0.01'
                            min='0.35'
                            value={stake}
                            onChange={e => setStake(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '10px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#ffffff',
                                color: '#0f172a',
                                textAlign: 'center',
                                fontWeight: 700,
                                boxSizing: 'border-box',
                            }}
                        />
                    </div>

                    <div>
                        <label
                            style={{
                                display: 'block',
                                textAlign: 'center',
                                fontSize: '11px',
                                fontWeight: 700,
                                color: '#64748b',
                                marginBottom: '6px',
                            }}
                        >
                            NO OF TRADES
                        </label>
                        <input
                            type='number'
                            min={1}
                            max={100}
                            value={numTrades}
                            onChange={e => setNumTrades(Number(e.target.value) || 1)}
                            style={{
                                width: '100%',
                                padding: '10px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#ffffff',
                                color: '#0f172a',
                                textAlign: 'center',
                                fontWeight: 700,
                                boxSizing: 'border-box',
                            }}
                        />
                    </div>
                </div>

                {(tradeType === 'Over/Under' || tradeType === 'Matches/Differs') && (
                    <div style={{ marginBottom: '18px', maxWidth: '240px', marginInline: 'auto' }}>
                        <label
                            style={{
                                display: 'block',
                                textAlign: 'center',
                                fontSize: '11px',
                                fontWeight: 700,
                                color: '#64748b',
                                marginBottom: '6px',
                            }}
                        >
                            PREDICTION DIGIT (0 - 9)
                        </label>
                        <select
                            value={barrierDigit}
                            onChange={e => setBarrierDigit(Number(e.target.value))}
                            style={{
                                width: '100%',
                                padding: '9px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#ffffff',
                                color: '#0f172a',
                                textAlign: 'center',
                                fontWeight: 700,
                            }}
                        >
                            {Array.from({ length: 10 }, (_, d) => (
                                <option key={d} value={d}>
                                    {d}
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                {/* DUAL DIRECT CONTRACT BUTTONS (Like DollarPrinter Even / Odd bar) */}
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '12px',
                        marginBottom: '16px',
                    }}
                >
                    {sideButtons.map(btn => (
                        <button
                            key={btn.contract}
                            type='button'
                            onClick={() => executeBulkOrders(btn.contract)}
                            style={{
                                padding: '12px',
                                borderRadius: '8px',
                                border: 'none',
                                backgroundColor: btn.bg,
                                color: '#ffffff',
                                fontSize: '14px',
                                fontWeight: 800,
                                cursor: 'pointer',
                            }}
                        >
                            {btn.label}
                        </button>
                    ))}
                </div>

                {/* ACTION BAR: RISK DISCLAIMER, RUN, EXECUTION */}
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '14px',
                        padding: '14px',
                        borderRadius: '12px',
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                    }}
                >
                    <button
                        type='button'
                        onClick={() => setShowDisclaimer(prev => !prev)}
                        style={{
                            padding: '9px 14px',
                            borderRadius: '8px',
                            border: 'none',
                            backgroundColor: '#facc15',
                            color: '#0f172a',
                            fontWeight: 700,
                            cursor: 'pointer',
                        }}
                    >
                        Risk Disclaimer
                    </button>

                    <button
                        type='button'
                        onClick={() => executeBulkOrders()}
                        style={{
                            padding: '10px 26px',
                            borderRadius: '8px',
                            border: 'none',
                            backgroundColor: isRunning ? '#dc2626' : '#0284c7',
                            color: '#ffffff',
                            fontWeight: 800,
                            cursor: 'pointer',
                        }}
                    >
                        {isRunning ? 'Stop' : 'Run'}
                    </button>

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
                        <span>Execution: {fastMode ? 'FAST' : 'NORMAL'}</span>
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
                            marginTop: '14px',
                            padding: '12px 14px',
                            borderRadius: '8px',
                            backgroundColor: '#fef9c3',
                            border: '1px solid #fde047',
                            fontSize: '12px',
                            color: '#713f12',
                        }}
                    >
                        Trading synthetic indices and contracts carries financial risk. Always test strategies on a demo account before trading live funds.
                    </div>
                )}

                {logs.length > 0 && (
                    <div
                        style={{
                            marginTop: '16px',
                            padding: '12px',
                            borderRadius: '10px',
                            backgroundColor: '#0f172a',
                            color: '#f8fafc',
                            fontSize: '12px',
                            maxHeight: '220px',
                            overflowY: 'auto',
                        }}
                    >
                        {logs.map(item => (
                            <div
                                key={item.id}
                                style={{
                                    padding: '4px 0',
                                    color: item.status === 'SUCCESS' ? '#4ade80' : '#f87171',
                                }}
                            >
                                [{item.status}] {item.message}
                            </div>
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
};

export default BulkTrader;

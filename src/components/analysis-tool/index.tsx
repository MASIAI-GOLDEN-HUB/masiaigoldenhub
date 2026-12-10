import { useEffect, useMemo, useState } from 'react';

interface DigitStats {
    total: number;
    counts: number[];
    percentages: number[];
    maxDigit: number;
    secondMaxDigit: number;
    minDigit: number;
    secondMinDigit: number;
    evenCount: number;
    oddCount: number;
    evenPct: number;
    oddPct: number;
    overCount: number;
    underCount: number;
    equalCount: number;
    overPct: number;
    underPct: number;
    equalPct: number;
    recentEO: ('E' | 'O')[];
    recentOU: ('U' | '=' | 'O')[];
}

function computeStats(digits: number[], barrier: number): DigitStats {
    const counts = Array<number>(10).fill(0);
    let evenCount = 0;
    let oddCount = 0;
    let overCount = 0;
    let underCount = 0;
    let equalCount = 0;

    for (const d of digits) {
        if (d >= 0 && d <= 9) {
            counts[d] += 1;
            if (d % 2 === 0) evenCount += 1;
            else oddCount += 1;

            if (d > barrier) overCount += 1;
            else if (d < barrier) underCount += 1;
            else equalCount += 1;
        }
    }

    const total = digits.length;
    const percentages = counts.map(c => (total > 0 ? (c / total) * 100 : 0));

    const rankedDesc = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => counts[b] - counts[a] || a - b);
    const rankedAsc = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => counts[a] - counts[b] || a - b);

    const maxDigit = rankedDesc[0] ?? 0;
    const secondMaxDigit = rankedDesc[1] ?? -1;
    const minDigit = rankedAsc[0] ?? 0;
    const secondMinDigit = rankedAsc[1] ?? -1;

    return {
        total,
        counts,
        percentages,
        maxDigit,
        secondMaxDigit,
        minDigit,
        secondMinDigit,
        evenCount,
        oddCount,
        evenPct: total > 0 ? (evenCount / total) * 100 : 0,
        oddPct: total > 0 ? (oddCount / total) * 100 : 0,
        overCount,
        underCount,
        equalCount,
        overPct: total > 0 ? (overCount / total) * 100 : 0,
        underPct: total > 0 ? (underCount / total) * 100 : 0,
        equalPct: total > 0 ? (equalCount / total) * 100 : 0,
        recentEO: digits.slice(-10).map(d => (d % 2 === 0 ? 'E' : 'O')),
        recentOU: digits.slice(-10).map(d => (d > barrier ? 'O' : d < barrier ? 'U' : '=')),
    };
}

const AnalysisTool = () => {
    const [symbol, setSymbol] = useState<string>('1HZ100V');
    const [tickCount, setTickCount] = useState<number>(100);
    const [barrier, setBarrier] = useState<number>(5);
    const [digits, setDigits] = useState<number[]>([]);
    const [latestPrice, setLatestPrice] = useState<string>('---');
    const [status, setStatus] = useState<string>('Connecting...');

    useEffect(() => {
        let active = true;
        setDigits([]);
        setLatestPrice('---');
        setStatus('Connecting...');
        const ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');

        ws.onopen = () => {
            if (!active) return;
            setStatus('Live');
            ws.send(
                JSON.stringify({
                    ticks_history: symbol,
                    end: 'latest',
                    count: tickCount,
                    style: 'ticks',
                    subscribe: 1,
                })
            );
        };

        ws.onmessage = event => {
            if (!active) return;
            try {
                const data = JSON.parse(event.data);
                if (data.error) {
                    setStatus(`Error: ${data.error.message}`);
                    return;
                }
                const pipSize = typeof data.pip_size === 'number' ? data.pip_size : data.tick?.pip_size ?? 2;

                if (data.msg_type === 'history' && Array.isArray(data.history?.prices)) {
                    const prices: (number | string)[] = data.history.prices;
                    const parsed = prices.map(q => {
                        const s = Number(q).toFixed(Math.max(0, pipSize));
                        return Number(s[s.length - 1]) || 0;
                    });
                    setDigits(parsed.slice(-tickCount));
                    if (prices.length > 0) {
                        setLatestPrice(Number(prices[prices.length - 1]).toFixed(Math.max(0, pipSize)));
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

        ws.onerror = () => {
            if (active) setStatus('Connection error');
        };
        ws.onclose = () => {
            if (active) setStatus('Disconnected');
        };

        return () => {
            active = false;
            ws.close();
        };
    }, [symbol, tickCount]);

    const stats = useMemo(() => computeStats(digits, barrier), [digits, barrier]);
    const currentDigit = stats.total > 0 ? digits[digits.length - 1] : null;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '16px', maxWidth: '1040px', margin: '0 auto' }}>
            <div style={{ padding: '18px', color: '#f8fafc', backgroundColor: '#0b1020', borderRadius: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '14px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <select
                            aria-label='Select market'
                            value={symbol}
                            onChange={e => setSymbol(e.target.value)}
                            style={{ padding: '8px 12px', borderRadius: '8px', backgroundColor: '#1e293b', color: '#f8fafc', border: '1px solid #334155' }}
                        >
                            <option value='1HZ100V'>Volatility 100 (1s)</option>
                            <option value='1HZ75V'>Volatility 75 (1s)</option>
                            <option value='1HZ50V'>Volatility 50 (1s)</option>
                            <option value='1HZ25V'>Volatility 25 (1s)</option>
                            <option value='1HZ10V'>Volatility 10 (1s)</option>
                            <option value='R_100'>Volatility 100</option>
                            <option value='R_75'>Volatility 75</option>
                            <option value='R_50'>Volatility 50</option>
                            <option value='R_25'>Volatility 25</option>
                            <option value='R_10'>Volatility 10</option>
                        </select>

                        <select
                            aria-label='Select tick window'
                            value={tickCount}
                            onChange={e => setTickCount(Number(e.target.value))}
                            style={{ padding: '8px 12px', borderRadius: '8px', backgroundColor: '#1e293b', color: '#f8fafc', border: '1px solid #334155' }}
                        >
                            <option value={50}>50 Ticks</option>
                            <option value={100}>100 Ticks</option>
                            <option value={250}>250 Ticks</option>
                            <option value={500}>500 Ticks</option>
                            <option value={1000}>1000 Ticks</option>
                        </select>
                    </div>

                    <span style={{ fontSize: '12px', fontWeight: 600, padding: '5px 10px', borderRadius: '999px', backgroundColor: '#1e293b', color: status === 'Live' ? '#4ade80' : '#fbbf24' }}>
                        ● {status} ({stats.total}/{tickCount})
                    </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', backgroundColor: '#111827', borderRadius: '10px', marginBottom: '16px' }}>
                    <span style={{ fontSize: '24px', fontWeight: 800, color: '#f8fafc' }}>{latestPrice}</span>
                    <span style={{ fontSize: '28px', fontWeight: 800, color: '#38bdf8' }}>
                        {currentDigit !== null ? currentDigit : '-'}
                    </span>
                </div>

                <div
                    className='masiai-dc-grid'
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(68px, 1fr))',
                        gap: '12px',
                        justifyItems: 'center',
                    }}
                >
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit => {
                        const isMost = stats.maxDigit === digit && stats.total > 0;
                        const isLeast = stats.minDigit === digit && stats.total > 0;
                        const isSecondMost = stats.secondMaxDigit === digit && !isMost && !isLeast && stats.total > 0;
                        const isSecondLeast = stats.secondMinDigit === digit && !isMost && !isLeast && stats.total > 0;
                        const isCurrent = currentDigit === digit;

                        let bg = '#f1f5f9';
                        let textColor = '#0f172a';
                        let border = '2px solid #cbd5e1';

                        if (isMost) {
                            bg = '#16a34a';
                            textColor = '#ffffff';
                            border = '2px solid #15803d';
                        } else if (isLeast) {
                            bg = '#ef4444';
                            textColor = '#ffffff';
                            border = '2px solid #dc2626';
                        } else if (isSecondMost) {
                            bg = '#0284c7';
                            textColor = '#ffffff';
                            border = '2px solid #0369a1';
                        } else if (isSecondLeast) {
                            bg = '#facc15';
                            textColor = '#1f2937';
                            border = '2px solid #eab308';
                        }

                        return (
                            <div key={digit} style={{ textAlign: 'center' }}>
                                <div style={{ height: '14px', fontSize: '10px', color: '#38bdf8', fontWeight: 700 }}>
                                    {isCurrent ? '▼' : ''}
                                </div>
                                <button
                                    type='button'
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
                                        cursor: 'pointer',
                                        transform: isCurrent ? 'scale(1.06)' : 'scale(1)',
                                        transition: 'transform 0.15s ease',
                                    }}
                                >
                                    <span style={{ fontSize: '16px', fontWeight: 800, lineHeight: 1.1 }}>{digit}</span>
                                    <span style={{ fontSize: '10px', fontWeight: 600, opacity: 0.9 }}>
                                        {stats.percentages[digit].toFixed(1)}%
                                    </span>
                                </button>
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
                        color: '#cbd5e1',
                        flexWrap: 'wrap',
                    }}
                >
                    <span>
                        <strong style={{ color: '#16a34a' }}>●</strong> most appearing ({stats.maxDigit})
                    </span>
                    <span>
                        <strong style={{ color: '#0284c7' }}>●</strong> 2nd most appearing (
                        {stats.secondMaxDigit >= 0 ? stats.secondMaxDigit : '-'})
                    </span>
                    <span>
                        <strong style={{ color: '#ef4444' }}>●</strong> least appearing ({stats.minDigit})
                    </span>
                    <span>
                        <strong style={{ color: '#facc15' }}>●</strong> 2nd least appearing (
                        {stats.secondMinDigit >= 0 ? stats.secondMinDigit : '-'})
                    </span>
                </div>
            </div>

            <div style={{ padding: '18px', color: '#0f172a', backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                    <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>Even</div>
                        <div style={{ fontSize: '20px', fontWeight: 800, margin: '6px 0' }}>
                            {stats.evenCount}{' '}
                            <span style={{ fontSize: '13px', fontWeight: 500, color: '#64748b' }}>
                                ({stats.evenPct.toFixed(1)}%)
                            </span>
                        </div>
                        <div style={{ height: '8px', borderRadius: '999px', backgroundColor: '#e2e8f0', overflow: 'hidden' }}>
                            <div style={{ width: `${stats.evenPct}%`, height: '100%', backgroundColor: '#16a34a' }} />
                        </div>
                    </div>

                    <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>Odd</div>
                        <div style={{ fontSize: '20px', fontWeight: 800, margin: '6px 0' }}>
                            {stats.oddCount}{' '}
                            <span style={{ fontSize: '13px', fontWeight: 500, color: '#64748b' }}>
                                ({stats.oddPct.toFixed(1)}%)
                            </span>
                        </div>
                        <div style={{ height: '8px', borderRadius: '999px', backgroundColor: '#e2e8f0', overflow: 'hidden' }}>
                            <div style={{ width: `${stats.oddPct}%`, height: '100%', backgroundColor: '#ef4444' }} />
                        </div>
                    </div>
                </div>

                <div style={{ marginTop: '12px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Recent E/O</div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {stats.recentEO.map((item, idx) => (
                            <span
                                key={idx}
                                style={{
                                    width: '26px',
                                    height: '26px',
                                    borderRadius: '50%',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    color: '#ffffff',
                                    backgroundColor: item === 'E' ? '#16a34a' : '#ef4444',
                                }}
                            >
                                {item}
                            </span>
                        ))}
                    </div>
                </div>
            </div>

            <div style={{ padding: '18px', color: '#0f172a', backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
                    <label style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>Over/Under Barrier:</label>
                    <select
                        value={barrier}
                        onChange={e => setBarrier(Number(e.target.value))}
                        style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc' }}
                    >
                        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => (
                            <option key={d} value={d}>
                                {d}
                            </option>
                        ))}
                    </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px' }}>
                    <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>Under (&lt;{barrier})</div>
                        <div style={{ fontSize: '20px', fontWeight: 800, margin: '6px 0' }}>
                            {stats.underCount}{' '}
                            <span style={{ fontSize: '13px', fontWeight: 500, color: '#64748b' }}>
                                ({stats.underPct.toFixed(1)}%)
                            </span>
                        </div>
                        <div style={{ height: '8px', borderRadius: '999px', backgroundColor: '#e2e8f0', overflow: 'hidden' }}>
                            <div style={{ width: `${stats.underPct}%`, height: '100%', backgroundColor: '#16a34a' }} />
                        </div>
                    </div>

                    <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>Equal (={barrier})</div>
                        <div style={{ fontSize: '20px', fontWeight: 800, margin: '6px 0' }}>
                            {stats.equalCount}{' '}
                            <span style={{ fontSize: '13px', fontWeight: 500, color: '#64748b' }}>
                                ({stats.equalPct.toFixed(1)}%)
                            </span>
                        </div>
                        <div style={{ height: '8px', borderRadius: '999px', backgroundColor: '#e2e8f0', overflow: 'hidden' }}>
                            <div style={{ width: `${stats.equalPct}%`, height: '100%', backgroundColor: '#64748b' }} />
                        </div>
                    </div>

                    <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: '#475569' }}>Over (&gt;{barrier})</div>
                        <div style={{ fontSize: '20px', fontWeight: 800, margin: '6px 0' }}>
                            {stats.overCount}{' '}
                            <span style={{ fontSize: '13px', fontWeight: 500, color: '#64748b' }}>
                                ({stats.overPct.toFixed(1)}%)
                            </span>
                        </div>
                        <div style={{ height: '8px', borderRadius: '999px', backgroundColor: '#e2e8f0', overflow: 'hidden' }}>
                            <div style={{ width: `${stats.overPct}%`, height: '100%', backgroundColor: '#ef4444' }} />
                        </div>
                    </div>
                </div>

                <div style={{ marginTop: '12px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Recent U/=/O</div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {stats.recentOU.map((item, idx) => (
                            <span
                                key={idx}
                                style={{
                                    width: '26px',
                                    height: '26px',
                                    borderRadius: '50%',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    color: '#ffffff',
                                    backgroundColor: item === 'U' ? '#16a34a' : item === 'O' ? '#ef4444' : '#64748b',
                                }}
                            >
                                {item}
                            </span>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AnalysisTool;

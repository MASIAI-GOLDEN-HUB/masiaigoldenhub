import { useEffect, useMemo, useState } from 'react';

interface DigitStats {
    total: number;
    counts: number[];
    percentages: number[];
    maxDigit: number;
    secondMaxDigit: number;
    thirdMaxDigit: number;
    minDigit: number;
    secondMinDigit: number;
    diffCount: number;
    diffPct: number;
}

function computeStats(digits: number[]): DigitStats {
    const counts = Array<number>(10).fill(0);
    for (const d of digits) {
        if (d >= 0 && d <= 9) counts[d] += 1;
    }
    const total = digits.length;
    const percentages = counts.map(c => (total > 0 ? (c / total) * 100 : 0));

    const rankedDesc = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => counts[b] - counts[a] || a - b);
    const rankedAsc = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => counts[a] - counts[b] || a - b);

    const maxDigit = rankedDesc[0] ?? 0;
    const secondMaxDigit = rankedDesc[1] ?? -1;
    const thirdMaxDigit = rankedDesc[2] ?? -1;
    const minDigit = rankedAsc[0] ?? 0;
    const secondMinDigit = rankedAsc[1] ?? -1;

    const firstCount = counts[maxDigit] ?? 0;
    const secondCount = secondMaxDigit >= 0 ? counts[secondMaxDigit] ?? 0 : 0;
    const diffCount = Math.abs(firstCount - secondCount);
    const diffPct = total > 0 ? (diffCount / total) * 100 : 0;

    return {
        total,
        counts,
        percentages,
        maxDigit,
        secondMaxDigit,
        thirdMaxDigit,
        minDigit,
        secondMinDigit,
        diffCount,
        diffPct,
    };
}

const AnalysisTool = () => {
    const [symbol, setSymbol] = useState<string>('1HZ100V');
    const [tickCount, setTickCount] = useState<number>(100);
    const [digits, setDigits] = useState<number[]>([]);

    useEffect(() => {
        let active = true;
        setDigits([]);
        const ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');

        ws.onopen = () => {
            if (!active) return;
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
                const pipSize = typeof data.pip_size === 'number' ? data.pip_size : data.tick?.pip_size ?? 2;

                if (data.msg_type === 'history' && Array.isArray(data.history?.prices)) {
                    const parsed = data.history.prices.map((q: number | string) => {
                        const s = Number(q).toFixed(Math.max(0, pipSize));
                        return Number(s[s.length - 1]) || 0;
                    });
                    setDigits(parsed.slice(-tickCount));
                } else if (data.msg_type === 'tick' && data.tick?.quote !== undefined) {
                    const s = Number(data.tick.quote).toFixed(Math.max(0, pipSize));
                    const d = Number(s[s.length - 1]) || 0;
                    setDigits(prev => [...prev.slice(-(tickCount - 1)), d]);
                }
            } catch {
                // ignore malformed frames
            }
        };

        return () => {
            active = false;
            ws.close();
        };
    }, [symbol, tickCount]);

    const stats = useMemo(() => computeStats(digits), [digits]);

    return (
        <div style={{ padding: '16px', color: '#f8fafc', backgroundColor: '#0b1020', borderRadius: '10px' }}>
            <div style={{ display: 'flex', gap: '10px', marginBottom: '16px', flexWrap: 'wrap' }}>
                <select
                    aria-label='Select market'
                    value={symbol}
                    onChange={e => setSymbol(e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: '6px', backgroundColor: '#1e293b', color: '#f8fafc' }}
                >
                    <option value='1HZ100V'>Volatility 100 (1s)</option>
                    <option value='1HZ75V'>Volatility 75 (1s)</option>
                    <option value='1HZ50V'>Volatility 50 (1s)</option>
                    <option value='1HZ25V'>Volatility 25 (1s)</option>
                    <option value='1HZ10V'>Volatility 10 (1s)</option>
                    <option value='R_100'>Volatility 100</option>
                    <option value='R_75'>Volatility 75</option>
                </select>

                <select
                    aria-label='Select tick window'
                    value={tickCount}
                    onChange={e => setTickCount(Number(e.target.value))}
                    style={{ padding: '6px 10px', borderRadius: '6px', backgroundColor: '#1e293b', color: '#f8fafc' }}
                >
                    <option value={50}>50 Ticks</option>
                    <option value={100}>100 Ticks</option>
                    <option value={250}>250 Ticks</option>
                    <option value={500}>500 Ticks</option>
                </select>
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
                    color: '#94a3b8',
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
                    <strong style={{ color: '#94a3b8' }}>●</strong> 3rd most appearing (
                    {stats.thirdMaxDigit >= 0 ? stats.thirdMaxDigit : '-'})
                </span>
                <span>
                    <strong style={{ color: '#ef4444' }}>●</strong> least appearing ({stats.minDigit})
                </span>
                <span>
                    <strong style={{ color: '#facc15' }}>●</strong> 2nd least appearing (
                    {stats.secondMinDigit >= 0 ? stats.secondMinDigit : '-'})
                </span>
                <span>
                    Diff (1st–2nd): <strong>{stats.diffCount}</strong> ({stats.diffPct.toFixed(1)}%)
                </span>
            </div>
        </div>
    );
};

export default AnalysisTool;

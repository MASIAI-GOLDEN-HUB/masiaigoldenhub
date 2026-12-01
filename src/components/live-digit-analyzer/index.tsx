import { useEffect, useState } from 'react';

const LiveDigitAnalyzer = () => {
    const [digits, setDigits] = useState<number[]>([]);

    useEffect(() => {
        const ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');

        ws.onopen = () => {
            ws.send(JSON.stringify({ ticks: 'R_100' }));
        };

        ws.onmessage = event => {
            const data = JSON.parse(event.data);
            if (data?.tick?.quote !== undefined) {
                const quoteStr = Number(data.tick.quote).toFixed(2);
                const lastDigit = Number(quoteStr.slice(-1));
                setDigits(prev => [...prev.slice(-49), lastDigit]);
            }
        };

        return () => ws.close();
    }, []);

    const counts = Array.from({ length: 10 }, (_, d) => digits.filter(x => x === d).length);
    const total = digits.length || 1;

    return (
        <div
            style={{
                background: '#0d1117',
                color: '#f0f6fc',
                padding: '12px 16px',
                borderBottom: '1px solid #21262d',
                fontFamily: 'sans-serif',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
                <strong>Masiai Golden Hub — Live Digit Analyzer (R_100)</strong>
                <span>Ticks: {digits.length}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 6 }}>
                {counts.map((count, digit) => {
                    const pct = Math.round((count / total) * 100);
                    return (
                        <div
                            key={digit}
                            style={{
                                background: '#161b22',
                                border: '1px solid #30363d',
                                borderRadius: 6,
                                padding: 6,
                                textAlign: 'center',
                            }}
                        >
                            <div style={{ fontWeight: 700, fontSize: 14, color: '#f5b700' }}>{digit}</div>
                            <div style={{ fontSize: 11, color: '#8b949e' }}>{pct}%</div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default LiveDigitAnalyzer;

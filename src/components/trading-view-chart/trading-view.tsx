import { useEffect, useState } from 'react';
import LiveChart from '@/components/trading-view';

interface TradingViewComponentProps {
    symbol?: string;
    theme?: 'dark' | 'light';
}

const TradingViewComponent = ({
    symbol = '1HZ75V',
    theme = 'dark',
}: TradingViewComponentProps) => {
    const [active_symbol, setActiveSymbol] = useState(symbol);
    const [view, setView] = useState<'deriv' | 'live'>('live');

    useEffect(() => {
        setActiveSymbol(symbol);
    }, [symbol]);

    const chart_src = `https://charts.deriv.com/deriv?hide-signup-true&symbol=${encodeURIComponent(active_symbol)}`;

    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                height: '100%',
                minHeight: '540px',
                backgroundColor: theme === 'dark' ? '#0b1020' : '#ffffff',
                borderRadius: '10px',
                overflow: 'hidden',
            }}
        >
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 14px',
                    backgroundColor: '#11182c',
                    borderBottom: '1px solid rgba(245, 158, 11, 0.25)',
                    color: '#f8fafc',
                    fontSize: '13px',
                }}
            >
                <span style={{ fontWeight: 600, color: '#fbbf24' }}>
                    Deriv TradingView — {active_symbol}
                </span>
                <span style={{ display: 'flex', gap: 6 }}>
                    {(['live', 'deriv'] as const).map(v => (
                        <button
                            key={v}
                            onClick={() => setView(v)}
                            style={{
                                padding: '4px 10px',
                                borderRadius: 6,
                                border: '1px solid #475569',
                                cursor: 'pointer',
                                fontSize: 12,
                                backgroundColor: view === v ? '#0284c7' : '#1e293b',
                                color: '#f8fafc',
                            }}
                        >
                            {v === 'live' ? 'Live Chart' : 'Deriv Chart'}
                        </button>
                    ))}
                </span>
                {view === 'deriv' && <select
                    aria-label="Select chart instrument"
                    value={active_symbol}
                    onChange={(e) => setActiveSymbol(e.target.value)}
                    style={{
                        backgroundColor: '#1e293b',
                        color: '#f8fafc',
                        border: '1px solid #475569',
                        borderRadius: '6px',
                        padding: '4px 8px',
                        fontSize: '12px',
                    }}
                >
                    <option value="1HZ75V">Volatility 75 (1s) Index</option>
                    <option value="R_75">Volatility 75 Index</option>
                    <option value="R_100">Volatility 100 Index</option>
                    <option value="frxEURUSD">EUR/USD</option>
                    <option value="frxXAUUSD">Gold / USD</option>
                </select>}
            </div>
            {view === 'live' ? (
                <LiveChart />
            ) : (
            <iframe
                id="trading-view-iframe"
                title={`Deriv Chart ${active_symbol}`}
                src={chart_src}
                style={{
                    flex: 1,
                    width: '100%',
                    height: '100%',
                    minHeight: '490px',
                    border: 'none',
                    backgroundColor: theme === 'dark' ? '#0b1020' : '#ffffff',
                }}
                allowFullScreen
            />
            )}
        </div>
    );
};

export default TradingViewComponent;

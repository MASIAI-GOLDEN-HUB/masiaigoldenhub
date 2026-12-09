import { useState } from 'react';
import LiveChart from '@/components/trading-view';
import TVWidget from './tv-widget';

interface TradingViewComponentProps {
    symbol?: string;
    theme?: 'dark' | 'light';
}

// Deriv's synthetic indices on TradingView use the DERIV: prefix.
const SYMBOLS: [string, string][] = [
    ['DERIV:VOLATILITY_100_1S_INDEX', 'Volatility 100 (1s) Index'],
    ['DERIV:VOLATILITY_75_1S_INDEX', 'Volatility 75 (1s) Index'],
    ['DERIV:VOLATILITY_50_1S_INDEX', 'Volatility 50 (1s) Index'],
    ['DERIV:VOLATILITY_25_1S_INDEX', 'Volatility 25 (1s) Index'],
    ['DERIV:VOLATILITY_10_1S_INDEX', 'Volatility 10 (1s) Index'],
    ['DERIV:VOLATILITY_100_INDEX', 'Volatility 100 Index'],
    ['DERIV:VOLATILITY_75_INDEX', 'Volatility 75 Index'],
    ['DERIV:VOLATILITY_50_INDEX', 'Volatility 50 Index'],
    ['DERIV:VOLATILITY_25_INDEX', 'Volatility 25 Index'],
    ['DERIV:VOLATILITY_10_INDEX', 'Volatility 10 Index'],
];

const TradingViewComponent = ({ theme = 'dark' }: TradingViewComponentProps) => {
    const [symbol, setSymbol] = useState(SYMBOLS[0][0]);
    const [view, setView] = useState<'tv' | 'live'>('tv');

    const button = (active: boolean): React.CSSProperties => ({
        padding: '5px 12px',
        borderRadius: 6,
        border: '1px solid #475569',
        cursor: 'pointer',
        fontSize: 12,
        backgroundColor: active ? '#0284c7' : '#1e293b',
        color: '#f8fafc',
    });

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
                    gap: 10,
                    flexWrap: 'wrap',
                    padding: '8px 14px',
                    backgroundColor: '#11182c',
                    borderBottom: '1px solid rgba(245, 158, 11, 0.25)',
                    color: '#f8fafc',
                    fontSize: '13px',
                }}
            >
                <span style={{ fontWeight: 600, color: '#fbbf24' }}>Deriv TradingView</span>
                <button style={button(view === 'tv')} onClick={() => setView('tv')}>
                    TradingView
                </button>
                <button style={button(view === 'live')} onClick={() => setView('live')}>
                    Live Chart
                </button>
                {view === 'tv' && (
                    <select
                        aria-label='Select chart instrument'
                        value={symbol}
                        onChange={e => setSymbol(e.target.value)}
                        style={{
                            marginLeft: 'auto',
                            backgroundColor: '#1e293b',
                            color: '#f8fafc',
                            border: '1px solid #475569',
                            borderRadius: '6px',
                            padding: '5px 8px',
                            fontSize: '12px',
                        }}
                    >
                        {SYMBOLS.map(([s, n]) => (
                            <option key={s} value={s}>
                                {n}
                            </option>
                        ))}
                    </select>
                )}
            </div>
            {view === 'tv' ? (
                <div style={{ position: 'relative', flex: 1, minHeight: 440 }}>
                    <TVWidget symbol={symbol} theme={theme} />
                </div>
            ) : (
                <LiveChart />
            )}
        </div>
    );
};

export default TradingViewComponent;

import { useState } from 'react';

interface TradingViewComponentProps {
    symbol?: string;
    theme?: 'dark' | 'light';
}

const CHART_ENDPOINTS = [
    { label: 'Deriv TradingView', url: 'https://charts.deriv.com/deriv' },
    { label: 'Deriv Charts Alt', url: 'https://charts.deriv.com/' },
];

const TradingViewComponent = ({ theme = 'light' }: TradingViewComponentProps) => {
    const [endpointIdx, setEndpointIdx] = useState<number>(0);
    const [reloadKey, setReloadKey] = useState<number>(0);

    const activeUrl = CHART_ENDPOINTS[endpointIdx].url;
    const isDark = theme === 'dark';

    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                height: '100%',
                minHeight: '620px',
                backgroundColor: isDark ? '#0e0e0e' : '#ffffff',
                borderRadius: '8px',
                overflow: 'hidden',
                border: '1px solid rgba(148, 163, 184, 0.25)',
            }}
        >
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                    padding: '6px 12px',
                    backgroundColor: isDark ? '#151924' : '#f8fafc',
                    borderBottom: '1px solid rgba(148, 163, 184, 0.25)',
                    fontSize: '12px',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {CHART_ENDPOINTS.map((ep, idx) => (
                        <button
                            key={ep.url}
                            type='button'
                            onClick={() => {
                                setEndpointIdx(idx);
                                setReloadKey(k => k + 1);
                            }}
                            style={{
                                padding: '4px 10px',
                                borderRadius: '5px',
                                border: endpointIdx === idx ? '1px solid #ff444f' : '1px solid #cbd5e1',
                                backgroundColor: endpointIdx === idx ? '#ff444f' : isDark ? '#1e293b' : '#ffffff',
                                color: endpointIdx === idx ? '#ffffff' : isDark ? '#f8fafc' : '#0f172a',
                                fontWeight: 600,
                                cursor: 'pointer',
                            }}
                        >
                            {ep.label}
                        </button>
                    ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                        type='button'
                        onClick={() => setReloadKey(k => k + 1)}
                        style={{
                            padding: '4px 10px',
                            borderRadius: '5px',
                            border: '1px solid #cbd5e1',
                            backgroundColor: isDark ? '#1e293b' : '#ffffff',
                            color: isDark ? '#f8fafc' : '#0f172a',
                            fontWeight: 600,
                            cursor: 'pointer',
                        }}
                    >
                        Reload Chart
                    </button>
                    <a
                        href={activeUrl}
                        target='_blank'
                        rel='noopener noreferrer'
                        style={{
                            padding: '4px 10px',
                            borderRadius: '5px',
                            border: '1px solid #cbd5e1',
                            backgroundColor: isDark ? '#1e293b' : '#ffffff',
                            color: isDark ? '#f8fafc' : '#0f172a',
                            fontWeight: 600,
                            textDecoration: 'none',
                        }}
                    >
                        Open Full Tab ↗
                    </a>
                </div>
            </div>

            <iframe
                key={`${activeUrl}-${reloadKey}`}
                src={activeUrl}
                title='Deriv TradingView Chart'
                style={{
                    width: '100%',
                    flex: 1,
                    minHeight: '580px',
                    border: 'none',
                    display: 'block',
                }}
                allow='fullscreen; clipboard-read; clipboard-write'
                allowFullScreen
            />
        </div>
    );
};

export default TradingViewComponent;
export { TradingViewComponent as TradingViewChart };

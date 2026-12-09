import { useEffect, useRef } from 'react';

// The official TradingView "Advanced Chart" widget. It brings the full TradingView toolbar:
// drawing tools, indicators, chart types, timeframes, fullscreen and screenshot.
// Deriv's synthetic indices use the DERIV: prefix on TradingView.
interface TVWidgetProps {
    symbol: string;
    theme?: 'dark' | 'light';
}

const TVWidget = ({ symbol, theme = 'dark' }: TVWidgetProps) => {
    const ref = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const host = ref.current;
        if (!host) return;
        host.innerHTML = '';

        const inner = document.createElement('div');
        inner.className = 'tradingview-widget-container__widget';
        inner.style.height = '100%';
        inner.style.width = '100%';
        host.appendChild(inner);

        const script = document.createElement('script');
        script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
        script.type = 'text/javascript';
        script.async = true;
        script.innerHTML = JSON.stringify({
            autosize: true,
            symbol,
            interval: '1',
            timezone: 'Etc/UTC',
            theme,
            style: '1',
            locale: 'en',
            allow_symbol_change: true,
            hide_side_toolbar: false,
            withdateranges: true,
            save_image: true,
            calendar: false,
            details: false,
            hide_volume: true,
            backgroundColor: theme === 'dark' ? '#0b1020' : '#ffffff',
            support_host: 'https://www.tradingview.com',
        });
        host.appendChild(script);

        return () => {
            host.innerHTML = '';
        };
    }, [symbol, theme]);

    return <div className='tradingview-widget-container' ref={ref} style={{ position: 'absolute', inset: 0 }} />;
};

export default TVWidget;

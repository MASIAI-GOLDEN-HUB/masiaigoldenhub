import React, { useEffect, useRef, useState } from 'react';
import { createChart, CandlestickSeries, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';

export const TradingViewChart: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const [symbol, setSymbol] = useState('R_25');
  const [granularity, setGranularity] = useState<number>(86400);
  const [status, setStatus] = useState<'Pause' | 'Contract closed' | 'Stop'>('Contract closed');
  const [lastPrice, setLastPrice] = useState<string>('3,116.7000');

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height: 440,
      layout: { background: { color: '#ffffff' }, textColor: '#1e293b' },
      grid: { vertLines: { color: '#f1f5f9' }, horzLines: { color: '#f1f5f9' } },
      rightPriceScale: { borderColor: '#e2e8f0' },
      timeScale: { borderColor: '#e2e8f0', timeVisible: true },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
    });

    chartRef.current = chart;
    seriesRef.current = series;

    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, []);

  useEffect(() => {
    const ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          ticks_history: symbol,
          adjust_start_time: 1,
          count: 150,
          end: 'latest',
          granularity,
          style: 'candles',
          subscribe: 1,
        })
      );
    };
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.msg_type === 'candles' && Array.isArray(data.candles) && seriesRef.current) {
        const formatted = data.candles.map((c: { epoch: number; open: string; high: string; low: string; close: string }) => ({
          time: c.epoch as UTCTimestamp,
          open: Number(c.open),
          high: Number(c.high),
          low: Number(c.low),
          close: Number(c.close),
        }));
        seriesRef.current.setData(formatted);
        if (formatted.length) {
          setLastPrice(formatted[formatted.length - 1].close.toFixed(4));
        }
      } else if (data.msg_type === 'ohlc' && data.ohlc && seriesRef.current) {
        const bar = {
          time: Number(data.ohlc.open_time) as UTCTimestamp,
          open: Number(data.ohlc.open),
          high: Number(data.ohlc.high),
          low: Number(data.ohlc.low),
          close: Number(data.ohlc.close),
        };
        seriesRef.current.update(bar);
        setLastPrice(bar.close.toFixed(4));
      }
    };
    return () => ws.close();
  }, [symbol, granularity]);

  return (
    <div style={{ padding: 12, maxWidth: '100%' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <select value={symbol} onChange={(e) => setSymbol(e.target.value)} style={{ padding: '6px 10px', fontWeight: 700 }}>
            <option value="R_25">R_25 (Volatility 25 Index)</option>
            <option value="R_75">R_75 (Volatility 75 Index)</option>
            <option value="R_100">R_100 (Volatility 100 Index)</option>
            <option value="1HZ100V">1HZ100V (Volatility 100 1s)</option>
          </select>
          <select value={granularity} onChange={(e) => setGranularity(Number(e.target.value))} style={{ padding: '6px 10px' }}>
            <option value={60}>1m</option>
            <option value={300}>5m</option>
            <option value={3600}>1h</option>
            <option value={86400}>24h</option>
          </select>
          <span style={{ fontWeight: 700, fontSize: 13 }}>Last: {lastPrice}</span>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" onClick={() => setStatus('Pause')} style={{ background: '#f59e0b', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 12px', fontWeight: 700, cursor: 'pointer' }}>
            II Pause
          </button>
          <span style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: 6, padding: '6px 12px', fontWeight: 700, fontSize: 12 }}>
            {status}
          </span>
          <button type="button" onClick={() => setStatus('Stop')} style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 12px', fontWeight: 700, cursor: 'pointer' }}>
            ■ Stop
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '38px minmax(0, 1fr)', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ background: '#f8fafc', borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 10, gap: 12, fontSize: 14 }}>
          <span>➕</span>
          <span>📈</span>
          <span>📏</span>
          <span>T</span>
          <span>📷</span>
        </div>
        <div ref={containerRef} style={{ width: '100%' }} />
      </div>
    </div>
  );
};

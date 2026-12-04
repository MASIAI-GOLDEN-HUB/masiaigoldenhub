// @ts-nocheck
import React, { useCallback, useEffect, useRef, useState } from 'react';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';

const MARKETS = [
    ['1HZ10V', 'Volatility 10 (1s) Index'],
    ['1HZ25V', 'Volatility 25 (1s) Index'],
    ['1HZ50V', 'Volatility 50 (1s) Index'],
    ['1HZ75V', 'Volatility 75 (1s) Index'],
    ['1HZ100V', 'Volatility 100 (1s) Index'],
    ['R_10', 'Volatility 10 Index'],
    ['R_25', 'Volatility 25 Index'],
    ['R_50', 'Volatility 50 Index'],
    ['R_75', 'Volatility 75 Index'],
    ['R_100', 'Volatility 100 Index'],
];
// [label, granularity in seconds (0 = ticks)]
const FRAMES: [string, number][] = [
    ['Ticks', 0],
    ['1m', 60],
    ['5m', 300],
    ['15m', 900],
    ['1h', 3600],
    ['4h', 14400],
];

type Candle = { t: number; o: number; h: number; l: number; c: number };

const TradingView = () => {
    const [symbol, setSymbol] = useState('R_100');
    const [frame, setFrame] = useState(60);
    const [style, setStyle] = useState<'candles' | 'line'>('candles');
    const [status, setStatus] = useState<'connecting' | 'live' | 'error'>('connecting');
    const [last, setLast] = useState<number | null>(null);
    const [attempt, setAttempt] = useState(0);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const data = useRef<Candle[]>([]);
    const subId = useRef<string | null>(null);
    const styleRef = useRef(style);
    styleRef.current = style;

    const draw = useCallback(() => {
        const canvas = canvasRef.current;
        const wrap = wrapRef.current;
        if (!canvas || !wrap) return;
        const dpr = window.devicePixelRatio || 1;
        const W = wrap.clientWidth;
        const H = wrap.clientHeight;
        if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
            canvas.width = W * dpr;
            canvas.height = H * dpr;
            canvas.style.width = `${W}px`;
            canvas.style.height = `${H}px`;
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#0b1220';
        ctx.fillRect(0, 0, W, H);

        const all = data.current;
        const padR = 70;
        const padB = 24;
        const plotW = W - padR;
        const plotH = H - padB - 10;
        const maxBars = Math.max(30, Math.floor(plotW / 8));
        const bars = all.slice(-maxBars);
        if (bars.length < 2) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = '14px sans-serif';
            ctx.fillText('Loading chart...', 20, 30);
            return;
        }
        let hi = Math.max(...bars.map(b => b.h));
        let lo = Math.min(...bars.map(b => b.l));
        const span = hi - lo || 1;
        hi += span * 0.08;
        lo -= span * 0.08;
        const y = (p: number) => 6 + ((hi - p) / (hi - lo)) * plotH;
        const step = plotW / bars.length;

        // grid + price labels
        ctx.font = '11px sans-serif';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= 5; i++) {
            const p = lo + ((hi - lo) * i) / 5;
            const yy = y(p);
            ctx.strokeStyle = '#1e293b';
            ctx.beginPath();
            ctx.moveTo(0, yy);
            ctx.lineTo(plotW, yy);
            ctx.stroke();
            ctx.fillStyle = '#94a3b8';
            ctx.fillText(p.toFixed(2), plotW + 6, yy);
        }
        // time labels
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#64748b';
        for (let i = 0; i < bars.length; i += Math.ceil(bars.length / 6)) {
            const d = new Date(bars[i].t * 1000);
            const lbl = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            ctx.fillText(lbl, i * step + 2, H - 6);
        }

        if (styleRef.current === 'line') {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            bars.forEach((b, i) => {
                const x = i * step + step / 2;
                i === 0 ? ctx.moveTo(x, y(b.c)) : ctx.lineTo(x, y(b.c));
            });
            ctx.stroke();
        } else {
            bars.forEach((b, i) => {
                const x = i * step + step / 2;
                const up = b.c >= b.o;
                ctx.strokeStyle = ctx.fillStyle = up ? '#22c55e' : '#ef4444';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x, y(b.h));
                ctx.lineTo(x, y(b.l));
                ctx.stroke();
                const bw = Math.max(1, step * 0.65);
                const top = y(Math.max(b.o, b.c));
                const h = Math.max(1, Math.abs(y(b.o) - y(b.c)));
                ctx.fillRect(x - bw / 2, top, bw, h);
            });
        }

        // last price marker
        const lp = bars[bars.length - 1].c;
        ctx.strokeStyle = '#38bdf8';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, y(lp));
        ctx.lineTo(plotW, y(lp));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(plotW, y(lp) - 9, padR, 18);
        ctx.fillStyle = '#fff';
        ctx.textBaseline = 'middle';
        ctx.fillText(lp.toFixed(2), plotW + 6, y(lp));
    }, []);

    useEffect(() => {
        let alive = true;
        data.current = [];
        setStatus('connecting');
        const ws = new WebSocket(WS_URL);
        const isTicks = frame === 0;

        ws.onopen = () => {
            const req: any = { ticks_history: symbol, end: 'latest', subscribe: 1 };
            if (isTicks) {
                req.count = 400;
                req.style = 'ticks';
            } else {
                req.count = 300;
                req.style = 'candles';
                req.granularity = frame;
            }
            ws.send(JSON.stringify(req));
        };
        ws.onmessage = e => {
            if (!alive) return;
            try {
                const d = JSON.parse(e.data);
                if (d.error) return setStatus('error');
                if (d.subscription?.id) subId.current = d.subscription.id;
                if (d.msg_type === 'history' && d.history) {
                    data.current = d.history.times.map((t: number, i: number) => {
                        const p = Number(d.history.prices[i]);
                        return { t, o: p, h: p, l: p, c: p };
                    });
                } else if (d.msg_type === 'tick' && d.tick) {
                    const p = Number(d.tick.quote);
                    data.current.push({ t: d.tick.epoch, o: p, h: p, l: p, c: p });
                    if (data.current.length > 1500) data.current.shift();
                } else if (d.msg_type === 'candles' && d.candles) {
                    data.current = d.candles.map((c: any) => ({ t: c.epoch, o: +c.open, h: +c.high, l: +c.low, c: +c.close }));
                } else if (d.msg_type === 'ohlc' && d.ohlc) {
                    const c = d.ohlc;
                    const bar = { t: Number(c.open_time), o: +c.open, h: +c.high, l: +c.low, c: +c.close };
                    const lastBar = data.current[data.current.length - 1];
                    if (lastBar && lastBar.t === bar.t) data.current[data.current.length - 1] = bar;
                    else data.current.push(bar);
                } else {
                    return;
                }
                const lb = data.current[data.current.length - 1];
                if (lb) setLast(lb.c);
                setStatus('live');
                draw();
            } catch {
                /* ignore */
            }
        };
        ws.onerror = () => alive && setStatus('error');
        return () => {
            alive = false;
            try {
                if (ws.readyState === WebSocket.OPEN && subId.current) ws.send(JSON.stringify({ forget: subId.current }));
                ws.close();
            } catch {
                /* noop */
            }
        };
    }, [symbol, frame, attempt, draw]);

    useEffect(() => {
        draw();
    }, [style, draw]);

    useEffect(() => {
        const ro = new ResizeObserver(() => draw());
        if (wrapRef.current) ro.observe(wrapRef.current);
        return () => ro.disconnect();
    }, [draw]);

    const sel: React.CSSProperties = { padding: '8px 10px', borderRadius: 6, border: '1px solid #334155', background: '#111a2e', color: '#e2e8f0' };
    const pill = (active: boolean): React.CSSProperties => ({
        padding: '6px 12px', borderRadius: 6, border: '1px solid #334155', cursor: 'pointer', fontWeight: 600,
        background: active ? '#0284c7' : '#111a2e', color: active ? '#fff' : '#cbd5e1',
    });

    return (
        <div style={{ height: 'calc(100dvh - 24rem)', minHeight: 380, display: 'flex', flexDirection: 'column', gap: 10, padding: 10, background: '#0b1220', borderRadius: 12, color: '#e2e8f0' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <select style={sel} value={symbol} onChange={e => setSymbol(e.target.value)}>
                    {MARKETS.map(([s, n]) => <option key={s} value={s}>{n}</option>)}
                </select>
                {FRAMES.map(([label, g]) => (
                    <button key={label} style={pill(frame === g)} onClick={() => setFrame(g)}>{label}</button>
                ))}
                <span style={{ width: 8 }} />
                <button style={pill(style === 'candles')} onClick={() => setStyle('candles')}>Candles</button>
                <button style={pill(style === 'line')} onClick={() => setStyle('line')}>Line</button>
                <span style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 18, color: '#38bdf8' }}>{last !== null ? last.toFixed(2) : '---'}</span>
                <span style={{ fontSize: 12, color: status === 'live' ? '#22c55e' : '#f59e0b' }}>
                    {status === 'live' ? '● Live' : status === 'error' ? 'Disconnected' : 'Connecting...'}
                </span>
                <button style={pill(false)} onClick={() => setAttempt(a => a + 1)}>Reconnect</button>
            </div>
            <div ref={wrapRef} style={{ flex: 1, minHeight: 240, position: 'relative' }}>
                <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0 }} />
            </div>
        </div>
    );
};

export default TradingView;

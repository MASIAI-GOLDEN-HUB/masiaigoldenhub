import React, { useEffect, useRef, useState } from 'react';
import { api_base } from '@/external/bot-skeleton';

const MARKETS = ['R_10', 'R_25', 'R_50', 'R_75', 'R_100', '1HZ10V', '1HZ25V', '1HZ50V', '1HZ75V', '1HZ100V'];
const WINDOW = 1000;
const gold = '#d9a21b';

const rules = (digits: number[]) => {
    const counts = Array(10).fill(0);
    digits.forEach(d => counts[d]++);
    const rank = counts.map((_, d) => d).sort((a, b) => counts[b] - counts[a]);
    const [green, blue] = rank;
    const share = (d: number) => (counts[d] * 100) / digits.length;
    const parity = green % 2;
    // green and blue on one side, green 11.5% or more, two more digits on that side at 10% or more
    const support = rank.filter(d => d % 2 === parity && d !== green && d !== blue && share(d) >= 10);
    const ok = blue % 2 === parity && share(green) >= 11.5 && support.length >= 2;
    // red: the lowest digit on the opposite side
    const red = [...rank].reverse().find(d => d % 2 !== parity)!;
    return { green, blue, red, parity, ok, support, top: share(green), side: parity === 0 ? 'Even' : 'Odd' };
};

// entry: the red digit, then straight after it another digit from the red side
const triggered = (previous: number, last: number, red: number) => previous === red && last !== red && last % 2 === red % 2;

// Replays past ticks. Profit on a win is an estimate: 82% of stake.
const replay = (digits: number[], stake: number) => {
    let profit = 0, wins = 0, losses = 0, streak = 0, worst = 0;
    let recovering: number | null = null;
    for (let i = WINDOW; i < digits.length - 1; i++) {
        let parity = recovering;
        if (parity === null) {
            const r = rules(digits.slice(i - WINDOW + 1, i + 1));
            if (!r.ok || !triggered(digits[i - 1], digits[i], r.red)) continue;
            parity = r.parity;
        }
        const size = stake * 2 ** streak;
        if (digits[i + 1] % 2 === parity) {
            profit += size * 0.82;
            wins++;
            streak = 0;
            recovering = null;
        } else {
            profit -= size;
            losses++;
            streak++;
            worst = Math.max(worst, streak);
            recovering = parity;
            if (streak === 4) {
                streak = 0;
                recovering = null;
            }
        }
        i++;
    }
    return { profit, wins, losses, worst };
};

const EvenOddScanner = () => {
    const [open, setOpen] = useState(false);
    const [progress, setProgress] = useState('');
    const [done, setDone] = useState(0);
    const [result, setResult] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);

    // button position, measured from the bottom left; drag it with a mouse or finger
    const [pos, setPos] = useState({ x: 12, y: 160 });
    const drag = useRef({ x: 0, y: 0, moved: false, active: false });
    const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
        drag.current = { x: e.clientX, y: e.clientY, moved: false, active: true };
        e.currentTarget.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: React.PointerEvent) => {
        const d = drag.current;
        if (!d.active) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 6) return; // a small shake is still a tap
        d.moved = true;
        d.x = e.clientX;
        d.y = e.clientY;
        setPos(p => ({
            x: Math.min(Math.max(p.x + dx, 0), window.innerWidth - 56),
            y: Math.min(Math.max(p.y - dy, 0), window.innerHeight - 56),
        }));
    };

    const [watch, setWatch] = useState<{ market: string; pip: number; digits: number[] } | null>(null);
    const [live, setLive] = useState('');
    const [signal, setSignal] = useState(false);

    // checks your conditions again on every new tick of the selected market
    useEffect(() => {
        if (!watch) return undefined;
        let digits = watch.digits.slice(-WINDOW);
        let streamId = '';
        let stopped = false;
        const listener = api_base.api.onMessage().subscribe(({ data }: any) => {
            if (data?.msg_type !== 'tick' || data.tick?.symbol !== watch.market) return;
            const last = Number(Number(data.tick.quote).toFixed(watch.pip).slice(-1));
            const previous = digits[digits.length - 1];
            digits = [...digits, last].slice(-WINDOW);
            const r = rules(digits);
            const now = r.ok && triggered(previous, last, r.red);
            setSignal(now);
            if (now) navigator.vibrate?.(300);
            setLive(
                now
                    ? `ENTRY NOW: trade ${r.side}`
                    : r.ok
                      ? `Watching. Last digit ${last}. Waiting for ${r.red}, then another ${r.parity ? 'even' : 'odd'} digit.`
                      : `Watching. Last digit ${last}. Market no longer fits your rules.`
            );
        });
        api_base.api
            .send({ ticks: watch.market, subscribe: 1 })
            .then((resp: any) => {
                streamId = resp?.subscription?.id || '';
                if (stopped && streamId) api_base.api.send({ forget: streamId });
            })
            .catch(() => {}); // already subscribed elsewhere: the ticks still arrive
        return () => {
            stopped = true;
            listener.unsubscribe();
            if (streamId) api_base.api.send({ forget: streamId });
        };
    }, [watch]);

    const stopWatching = () => {
        setWatch(null);
        setLive('');
        setSignal(false);
    };

    const scan = async () => {
        stopWatching();
        setBusy(true);
        setResult([]);
        setDone(0);
        try {
            let best: { market: string; r: ReturnType<typeof rules>; digits: number[]; pip: number } | null = null;
            for (let i = 0; i < MARKETS.length; i++) {
                const market = MARKETS[i];
                setProgress(`Scanning ${market} (${i + 1}/${MARKETS.length})...`);
                const resp = await api_base.api.send({ ticks_history: market, count: 5000, end: 'latest', style: 'ticks' });
                const pip = resp.pip_size ?? 2;
                const digits = resp.history.prices.map((p: number) => Number(Number(p).toFixed(pip).slice(-1)));
                const r = rules(digits.slice(-WINDOW));
                if (r.ok && (!best || r.top > best.r.top)) best = { market, r, digits, pip };
                setDone(i + 1);
            }
            if (!best) {
                setResult(['No market fits your rules right now. Scan again later.']);
            } else {
                const { market, r, digits, pip } = best;
                const t = replay(digits, 0.5);
                setWatch({ market, pip, digits });
                setResult([
                    `Selected market: ${market}`,
                    `Trade type: ${r.side}`,
                    `Green ${r.green} (${r.top.toFixed(1)}%), blue ${r.blue}, support ${r.support.join(', ')}.`,
                    `Past test: ${t.wins} wins, ${t.losses} losses, longest losing run ${t.worst}, result ${t.profit.toFixed(2)} USD (estimated).`,
                ]);
            }
        } catch (e: any) {
            setResult([e?.error?.message || 'Could not load ticks. Check your connection and try again.']);
        }
        setProgress('');
        setBusy(false);
    };

    const button = { border: 0, borderRadius: 8, padding: '10px 14px', background: gold, color: '#000', fontWeight: 700, cursor: 'pointer' };

    return (
        <div style={{ color: 'var(--text-general)', fontSize: 14 }}>
            {open && (
                <div style={{ position: 'fixed', top: '12vh', left: '50%', transform: 'translateX(-50%)', zIndex: 1000, width: 'min(320px, 92vw)', boxSizing: 'border-box', maxHeight: '70vh', overflowY: 'auto', padding: 14, display: 'grid', gap: 10, background: 'var(--general-main-1)', border: `1px solid ${gold}`, borderRadius: 12 }}>
                    <strong>AI Even/Odd scanner</strong>
                    <button type='button' style={button} disabled={busy} onClick={scan}>
                        {busy ? 'Scanning markets...' : 'Scan markets'}
                    </button>
                    {busy && (
                        <>
                            <div>{progress}</div>
                            <progress value={done} max={MARKETS.length} style={{ width: '100%', accentColor: gold }} />
                        </>
                    )}
                    {result.map(line => <div key={line}>{line}</div>)}
                    {watch && (
                        <>
                            <div style={{ padding: 10, borderRadius: 8, fontWeight: 700, background: signal ? '#00a79e' : 'transparent', color: signal ? '#fff' : 'inherit' }}>
                                {live || 'Starting live watch...'}
                            </div>
                            <button type='button' style={button} onClick={stopWatching}>
                                Stop watching
                            </button>
                        </>
                    )}
                </div>
            )}
            <button
                type='button'
                style={{ ...button, position: 'fixed', left: pos.x, bottom: pos.y, zIndex: 1001, background: signal ? '#00a79e' : gold, width: 56, height: 56, padding: 0, borderRadius: '50%', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', touchAction: 'none' }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => (drag.current.active = false)}
                onPointerCancel={() => (drag.current.active = false)}
                onClick={() => {
                    if (!drag.current.moved) setOpen(!open);
                    drag.current.moved = false;
                }}
            >
                {open ? '✕' : 'E/O'}
            </button>
        </div>
    );
};

export default EvenOddScanner;

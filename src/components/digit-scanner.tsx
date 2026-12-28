import React, { useState } from 'react';
import { api_base } from '@/external/bot-skeleton';

const MARKETS = ['R_10', 'R_25', 'R_50', 'R_75', 'R_100', '1HZ10V', '1HZ25V', '1HZ50V', '1HZ75V', '1HZ100V'];
const WINDOW = 1000;
const gold = '#d9a21b';

const rules = (digits: number[]) => {
    const counts = Array(10).fill(0);
    digits.forEach(d => counts[d]++);
    const rank = counts.map((_, d) => d).sort((a, b) => counts[b] - counts[a]);
    const [green, blue, third] = rank;
    const yellow = rank[8];
    const gap = ((counts[green] - counts[yellow]) * 100) / digits.length;
    let side = null;
    if (gap >= 1 && blue >= 6) side = { first: 'Under 6', recovery: 'Under 5', win: (d: number) => d < 6, rwin: (d: number) => d < 5 };
    if (gap >= 1 && blue <= 3) side = { first: 'Over 3', recovery: 'Over 4', win: (d: number) => d > 3, rwin: (d: number) => d > 4 };
    return { green, blue, third, yellow, gap, side };
};

// Replays past ticks. Profit on a win is an estimate: 52% of stake first, 82% on recovery.
const replay = (digits: number[], stake: number) => {
    let profit = 0, wins = 0, losses = 0, streak = 0, worst = 0;
    let recovering: ReturnType<typeof rules>['side'] = null;
    for (let i = WINDOW; i < digits.length - 1; i++) {
        let side = recovering;
        if (!side) {
            const r = rules(digits.slice(i - WINDOW + 1, i + 1));
            if (!r.side || digits[i] !== r.third) continue;
            side = r.side;
        }
        const next = digits[i + 1];
        const size = stake * 2 ** streak;
        const won = recovering ? side.rwin(next) : side.win(next);
        if (won) {
            profit += size * (recovering ? 0.82 : 0.52);
            wins++;
            streak = 0;
            recovering = null;
        } else {
            profit -= size;
            losses++;
            streak++;
            worst = Math.max(worst, streak);
            recovering = side;
            if (streak === 4) {
                // stop loss: give up on this run
                streak = 0;
                recovering = null;
            }
        }
        i++;
    }
    return { profit, wins, losses, worst };
};

const DigitScanner = () => {
    const [open, setOpen] = useState(false);
    const [market, setMarket] = useState('R_100');
    const [result, setResult] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);

    const scan = async () => {
        setBusy(true);
        try {
            const resp = await api_base.api.send({ ticks_history: market, count: 5000, end: 'latest', style: 'ticks' });
            const pip = resp.pip_size ?? 2;
            const digits = resp.history.prices.map((p: number) => Number(Number(p).toFixed(pip).slice(-1)));
            const r = rules(digits.slice(-WINDOW));
            const now = digits[digits.length - 1];
            const t = replay(digits, 0.5);
            setResult([
                `Green ${r.green}, blue ${r.blue}, third ${r.third}, yellow ${r.yellow}. Gap ${r.gap.toFixed(1)}%.`,
                !r.side
                    ? 'No trade: blue is 4 or 5, or the gap is under 1%.'
                    : now === r.third
                      ? `Entry now: ${r.side.first}. Recovery: ${r.side.recovery}.`
                      : `Wait for digit ${r.third}, then ${r.side.first}. Recovery: ${r.side.recovery}.`,
                `Past test (0.50 stake, doubles after a loss, stops at 4): ${t.wins} wins, ${t.losses} losses, longest losing run ${t.worst}, result ${t.profit.toFixed(2)} USD (estimated).`,
            ]);
        } catch (e: any) {
            setResult([e?.error?.message || 'Could not load ticks. Check your connection and try again.']);
        }
        setBusy(false);
    };

    const button = { border: 0, borderRadius: 8, padding: '10px 14px', background: gold, color: '#000', fontWeight: 700, cursor: 'pointer' };

    return (
        <div style={{ position: 'fixed', left: 76, bottom: 56, zIndex: 1000, color: 'var(--text-general)', fontSize: 14 }}>
            {open && (
                <div style={{ width: 320, maxHeight: '60vh', overflowY: 'auto', marginBottom: 8, padding: 14, display: 'grid', gap: 10, background: 'var(--general-main-1)', border: `1px solid ${gold}`, borderRadius: 12 }}>
                    <strong>Over/Under scanner</strong>
                    <select value={market} onChange={e => { setMarket(e.target.value); setResult([]); }} style={{ padding: 8 }}>
                        {MARKETS.map(m => <option key={m}>{m}</option>)}
                    </select>
                    <button type='button' style={button} disabled={busy} onClick={scan}>
                        {busy ? 'Scanning...' : 'Scan and test'}
                    </button>
                    {result.map(line => <div key={line}>{line}</div>)}
                </div>
            )}
            <button type='button' style={{ ...button, height: 52 }} onClick={() => setOpen(!open)}>
                {open ? 'Close' : 'Scanner'}
            </button>
        </div>
    );
};

export default DigitScanner;

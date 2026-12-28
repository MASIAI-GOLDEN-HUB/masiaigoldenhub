import React, { useRef, useState } from 'react';
import { api_base, load } from '@/external/bot-skeleton';
import { save_types } from '@/external/bot-skeleton/constants/save-type';
import { useStore } from '@/hooks/useStore';

const MARKETS = ['R_10', 'R_25', 'R_50', 'R_75', 'R_100', '1HZ10V', '1HZ25V', '1HZ50V', '1HZ75V', '1HZ100V'];
const WINDOW = 1000;
const gold = '#d9a21b';

const rules = (digits: number[]) => {
    const counts = Array(10).fill(0);
    digits.forEach(d => counts[d]++);
    const rank = counts.map((_, d) => d).sort((a, b) => counts[b] - counts[a]);
    const [green, blue, third] = rank;
    const yellow = rank[8];
    const gap = ((counts[green] - counts[blue]) * 100) / digits.length;
    let side = null;
    if (gap >= 1 && blue >= 4) side = { first: 'Over 3', recovery: 'Over 4', win: (d: number) => d > 3, rwin: (d: number) => d > 4 };
    if (gap >= 1 && blue <= 3) side = { first: 'Under 6', recovery: 'Under 5', win: (d: number) => d < 6, rwin: (d: number) => d < 5 };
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

// Fills your bot with the scan result and adds the entry digit condition.
const prepareBot = (text: string, market: string, entry: number, under: boolean) => {
    const doc = new DOMParser().parseFromString(text, 'text/xml');
    const all = (selector: string) => Array.from(doc.querySelectorAll(selector));
    const varField = (name: string) => all('field[name="VAR"]').find(f => f.textContent === name)!;
    const setVar = (name: string, value: number) => {
        const block = varField(name) && all('block[type="variables_set"]').find(b => b.querySelector(':scope > field')?.textContent === name);
        const num = block?.querySelector(':scope > value [name="NUM"]');
        if (!num) throw new Error(`Your bot has no "${name}" setting.`);
        num.textContent = String(value);
    };
    all('field[name="SYMBOL_LIST"]')[0].textContent = market;
    setVar('strategy (1=Under, 2=Over)', under ? 1 : 2);
    setVar('Initial Prediction', under ? 6 : 3);
    setVar('Recovery Prediction', under ? 5 : 4);

    const el = (tag: string, attrs: Record<string, string> = {}, ...children: (Element | string)[]) => {
        const node = doc.createElementNS(doc.documentElement.namespaceURI, tag);
        Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
        node.append(...children);
        return node;
    };
    const getVar = (name: string) => el('block', { type: 'variables_get' }, varField(name).cloneNode(true) as Element);
    const compare = (op: string, a: Element, b: Element) =>
        el('block', { type: 'logic_compare' }, el('field', { name: 'OP' }, op), el('value', { name: 'A' }, a), el('value', { name: 'B' }, b));

    // stake starts at 0.50; take profit and stop loss follow whatever stake you type
    setVar('stake', 0.5);
    const timesStake = (name: string, times: number) => {
        const block = all('block[type="variables_set"]').find(b => b.querySelector(':scope > field')?.textContent === name)!;
        const value = block.querySelector(':scope > value')!;
        value.replaceChildren(
            el(
                'block',
                { type: 'math_arithmetic' },
                el('field', { name: 'OP' }, 'MULTIPLY'),
                el('value', { name: 'A' }, getVar('stake')),
                el('value', { name: 'B' }, el('block', { type: 'math_number' }, el('field', { name: 'NUM' }, String(times))))
            )
        );
    };
    timesStake('Take profit', 5);
    timesStake('Stop Loss', 14);

    const stack = doc.querySelector('block[type="before_purchase"] > statement[name="BEFOREPURCHASE_STACK"]')!;
    const purchase = stack.firstElementChild!;
    // buy when recovering, or when the last digit is the entry digit
    const condition = el(
        'block',
        { type: 'logic_operation' },
        el('field', { name: 'OP' }, 'OR'),
        el('value', { name: 'A' }, compare('NEQ', getVar('prediction'), getVar('Initial Prediction'))),
        el('value', { name: 'B' }, compare('EQ', el('block', { type: 'last_digit' }), el('block', { type: 'math_number' }, el('field', { name: 'NUM' }, String(entry)))))
    );
    stack.append(el('block', { type: 'controls_if' }, el('value', { name: 'IF0' }, condition), el('statement', { name: 'DO0' }, purchase)));
    return new XMLSerializer().serializeToString(doc);
};

const DigitScanner = () => {
    const { dashboard } = useStore() as any;
    const [found, setFound] = useState<{ market: string; entry: number; under: boolean } | null>(null);
    const [open, setOpen] = useState(false);
    const [progress, setProgress] = useState('');
    const [done, setDone] = useState(0);
    const [result, setResult] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);

    // button position, measured from the bottom left; drag it with a mouse or finger
    const [pos, setPos] = useState({ x: 12, y: 90 });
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
            x: Math.min(Math.max(p.x + dx, 0), window.innerWidth - 90),
            y: Math.min(Math.max(p.y - dy, 0), window.innerHeight - 56),
        }));
    };

    const scan = async () => {
        setBusy(true);
        setResult([]);
        setFound(null);
        setDone(0);
        try {
            let best: { market: string; gap: number; r: ReturnType<typeof rules>; digits: number[] } | null = null;
            for (let i = 0; i < MARKETS.length; i++) {
                const market = MARKETS[i];
                setProgress(`Scanning ${market} (${i + 1}/${MARKETS.length})...`);
                const resp = await api_base.api.send({ ticks_history: market, count: 5000, end: 'latest', style: 'ticks' });
                const pip = resp.pip_size ?? 2;
                const digits = resp.history.prices.map((p: number) => Number(Number(p).toFixed(pip).slice(-1)));
                const r = rules(digits.slice(-WINDOW));
                // pick the market that fits your rules with the widest green to blue gap
                if (r.side && (!best || r.gap > best.gap)) best = { market, gap: r.gap, r, digits };
                setDone(i + 1);
            }
            if (!best?.r.side) {
                setResult(['No market fits your rules right now. Scan again later.']);
            } else {
                const { market, r, digits } = best;
                const t = replay(digits, 0.5);
                setFound({ market, entry: r.third, under: r.side!.first === 'Under 6' });
                setResult([
                    `Selected market: ${market}`,
                    `Trade type: ${r.side!.first}, recovery ${r.side!.recovery}`,
                    `Entry digit: ${r.third}. Green ${r.green}, blue ${r.blue}, gap ${r.gap.toFixed(1)}%.`,
                    `Past test: ${t.wins} wins, ${t.losses} losses, result ${t.profit.toFixed(2)} USD (estimated).`,
                ]);
            }
        } catch (e: any) {
            setResult([e?.error?.message || 'Could not load ticks. Check your connection and try again.']);
        }
        setProgress('');
        setBusy(false);
    };

    const loadBot = async () => {
        if (!found) return;
        try {
            const res = await fetch('/bots/masiai-flexi-over-under.xml');
            if (!res.ok) throw new Error('Could not find your bot file on the site.');
            const xml = prepareBot(await res.text(), found.market, found.entry, found.under);
            dashboard.setActiveTab(1); // Bot Builder
            let workspace = null;
            for (let i = 0; i < 50 && !workspace; i++) {
                await new Promise(r => setTimeout(r, 200));
                workspace = (window as any).Blockly?.derivWorkspace;
            }
            if (!workspace) throw new Error('Open Bot Builder once, then press Load bot again.');
            await load({
                block_string: xml,
                file_name: 'Masiai Flexi Over Under',
                workspace,
                from: save_types.UNSAVED,
                drop_event: null,
                strategy_id: null,
                showIncompatibleStrategyDialog: null,
            });
            setOpen(false);
        } catch (e: any) {
            setResult([e?.message || 'Could not load the bot.']);
        }
    };

    const button = { border: 0, borderRadius: 8, padding: '10px 14px', background: gold, color: '#000', fontWeight: 700, cursor: 'pointer' };

    return (
        <div style={{ color: 'var(--text-general)', fontSize: 14 }}>
            {open && (
                <div style={{ position: 'fixed', top: '12vh', left: '50%', transform: 'translateX(-50%)', zIndex: 1000, width: 'min(320px, 92vw)', boxSizing: 'border-box', maxHeight: '70vh', overflowY: 'auto', padding: 14, display: 'grid', gap: 10, background: 'var(--general-main-1)', border: `1px solid ${gold}`, borderRadius: 12 }}>
                    <strong>Over/Under scanner</strong>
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
                    {found && (
                        <button type='button' style={button} disabled={busy} onClick={loadBot}>
                            Load bot
                        </button>
                    )}
                </div>
            )}
            <button
                type='button'
                style={{ ...button, position: 'fixed', left: pos.x, bottom: pos.y, zIndex: 1001, height: 52, touchAction: 'none' }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => (drag.current.active = false)}
                onPointerCancel={() => (drag.current.active = false)}
                onClick={() => {
                    if (!drag.current.moved) setOpen(!open);
                    drag.current.moved = false;
                }}
            >
                {open ? 'Close' : 'Scanner'}
            </button>
        </div>
    );
};

export default DigitScanner;

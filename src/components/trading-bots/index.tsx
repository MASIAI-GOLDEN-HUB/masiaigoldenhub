// @ts-nocheck
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { load } from '@/external/bot-skeleton';
import { save_types } from '@/external/bot-skeleton/constants/save-type';
import { useStore } from '@/hooks/useStore';
import { isDemoAccount } from '@/utils/account-helpers';
import { api_base } from '@/external/bot-skeleton';

const WS_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';
const CATEGORIES = ['Free Bots', 'Scalper Bots', 'SpeedBots', 'Calculator', 'Strategies'];

const MARKETS: [string, string][] = [
    ['1HZ10V', 'Volatility 10 (1s)'],
    ['1HZ25V', 'Volatility 25 (1s)'],
    ['1HZ50V', 'Volatility 50 (1s)'],
    ['1HZ75V', 'Volatility 75 (1s)'],
    ['1HZ100V', 'Volatility 100 (1s)'],
    ['R_10', 'Volatility 10'],
    ['R_25', 'Volatility 25'],
    ['R_50', 'Volatility 50'],
    ['R_75', 'Volatility 75'],
    ['R_100', 'Volatility 100'],
];
// A market is "nice" when it shows this many digits in a row at or below / above the limit
const RULES = [
    { id: 'over1', name: 'Over 1: 3 digits at or below 1', kind: 'low', limit: 1, streak: 3 },
    { id: 'under8', name: 'Under 8: 3 digits at or above 8', kind: 'high', limit: 8, streak: 3 },
    { id: 'over2', name: 'Over 2: 4 digits at or below 2', kind: 'low', limit: 2, streak: 4 },
    { id: 'under7', name: 'Under 7: 4 digits at or above 7', kind: 'high', limit: 7, streak: 4 },
    { id: 'over3', name: 'Over 3: 5 digits at or below 3', kind: 'low', limit: 3, streak: 5 },
    { id: 'under6', name: 'Under 6: 5 digits at or above 6', kind: 'high', limit: 6, streak: 5 },
];

type Props = { onLoaded?: () => void };

const TradingBots = ({ onLoaded }: Props) => {
    const { run_panel } = useStore() as any;
    const [bots, setBots] = useState<any[]>([]);
    const [cat, setCat] = useState('Free Bots');
    const [q, setQ] = useState('');
    const [msg, setMsg] = useState('');

    // smart market finder
    const [finderBot, setFinderBot] = useState('');
    const [ruleId, setRuleId] = useState('over1');
    const [selected, setSelected] = useState<string[]>(MARKETS.map(m => m[0]));
    const [autoRun, setAutoRun] = useState(false);
    const [scanning, setScanning] = useState(false);
    const [finderMsg, setFinderMsg] = useState('');
    const [liveStreaks, setLiveStreaks] = useState<Record<string, number>>({});
    const wsRef = useRef<WebSocket | null>(null);
    const streaks = useRef<Record<string, number>>({});
    const subIds = useRef<string[]>([]);
    const found = useRef(false);

    useEffect(() => {
        fetch('/bots/catalog.json')
            .then(r => r.json())
            .then(list => {
                setBots(list);
                if (list[0]) setFinderBot(list[0].id);
            })
            .catch(() => setMsg('Could not load the bot list.'));
    }, []);

    const shown = useMemo(
        () => bots.filter(b => b.category === cat && b.name.toLowerCase().includes(q.toLowerCase())),
        [bots, cat, q]
    );

    const waitForWorkspace = async () => {
        for (let i = 0; i < 10; i++) {
            if (window.Blockly?.derivWorkspace) return window.Blockly.derivWorkspace;
            await new Promise(r => setTimeout(r, 600));
        }
        return null;
    };

    // Load a bot (optionally forcing a market) and optionally press Run. Returns true on success.
    const loadBot = async (bot: any, symbol?: string, run = false) => {
        try {
            const res = await fetch(`/bots/${bot.file}`);
            if (!res.ok) throw new Error('missing');
            let xml = await res.text();
            let replaced = false;
            if (symbol) {
                xml = xml.replace(/(<field name="SYMBOL_LIST">)[^<]*(<\/field>)/, (_m, a, b) => {
                    replaced = true;
                    return `${a}${symbol}${b}`;
                });
            }
            onLoaded?.(); // switch to Bot Builder so the workspace exists
            const workspace = await waitForWorkspace();
            if (!workspace) {
                setMsg('Open Bot Builder once, then press Load again.');
                return false;
            }
            await load({
                block_string: xml,
                file_name: bot.name,
                workspace,
                from: save_types.UNSAVED,
                drop_event: null,
                strategy_id: null,
                showIncompatibleStrategyDialog: null,
            });
            if (symbol && !replaced) setFinderMsg(`Loaded "${bot.name}", but it has no market field to change. It will use its own market.`);
            if (run) {
                await new Promise(r => setTimeout(r, 800));
                await run_panel.onRunButtonClick();
            }
            return true;
        } catch {
            setMsg(`"${bot.name}" file is not uploaded yet. Add public/bots/${bot.file} to the repo.`);
            return false;
        }
    };

    const stopScan = (text?: string) => {
        setScanning(false);
        try {
            const ws = wsRef.current;
            if (ws && ws.readyState === WebSocket.OPEN) subIds.current.forEach(id => ws.send(JSON.stringify({ forget: id })));
            ws?.close();
        } catch {
            /* noop */
        }
        wsRef.current = null;
        subIds.current = [];
        if (text) setFinderMsg(text);
    };

    useEffect(() => () => stopScan(), []); // eslint-disable-line

    const startScan = () => {
        setFinderMsg('');
        const bot = bots.find(b => b.id === finderBot);
        const rule = RULES.find(r => r.id === ruleId)!;
        if (!bot) return setFinderMsg('Choose a bot first.');
        if (selected.length === 0) return setFinderMsg('Select at least one market.');
        if (autoRun) {
            if (!api_base?.api || !api_base.is_authorized) return setFinderMsg('Log in first to let the bot run automatically.');
            const loginid = api_base.account_info?.loginid || '';
            if (!isDemoAccount(loginid)) {
                const ok = window.confirm(
                    `REAL ACCOUNT (${loginid})\n\nWhen a market is found, "${bot.name}" will start trading by itself using the stake saved inside the bot.\n\nContinue?`
                );
                if (!ok) return;
            }
        }
        found.current = false;
        streaks.current = {};
        setLiveStreaks({});
        setScanning(true);
        setFinderMsg(`Scanning ${selected.length} market(s) for: ${rule.name}...`);
        const ws = new WebSocket(WS_URL);
        wsRef.current = ws;
        ws.onopen = () => selected.forEach(sym => ws.send(JSON.stringify({ ticks: sym, subscribe: 1 })));
        ws.onmessage = async e => {
            if (found.current) return;
            try {
                const d = JSON.parse(e.data);
                if (d.subscription?.id && !subIds.current.includes(d.subscription.id)) subIds.current.push(d.subscription.id);
                if (d.msg_type !== 'tick' || !d.tick) return;
                const sym = d.tick.symbol;
                const pip = typeof d.tick.pip_size === 'number' ? d.tick.pip_size : 2;
                const digit = Number(Number(d.tick.quote).toFixed(pip).slice(-1));
                const ok = rule.kind === 'low' ? digit <= rule.limit : digit >= rule.limit;
                const next = ok ? (streaks.current[sym] || 0) + 1 : 0;
                streaks.current[sym] = next;
                setLiveStreaks(prev => ({ ...prev, [sym]: next }));
                if (next >= rule.streak) {
                    found.current = true;
                    stopScan(`Market found: ${sym}. Loading "${bot.name}"...`);
                    const okLoad = await loadBot(bot, sym, autoRun);
                    if (okLoad) setFinderMsg(`"${bot.name}" is set to ${sym}${autoRun ? ' and started.' : '. Press Run to start it.'}`);
                }
            } catch {
                /* ignore malformed frames */
            }
        };
        ws.onerror = () => stopScan('Connection error. Scan stopped.');
    };

    const toggleMarket = (sym: string) => setSelected(p => (p.includes(sym) ? p.filter(x => x !== sym) : [...p, sym]));
    const rule = RULES.find(r => r.id === ruleId)!;

    return (
        <div style={{ padding: '16px 16px 120px', color: 'var(--text-general)', height: 'calc(100vh - 200px)', overflowY: 'auto', boxSizing: 'border-box', WebkitOverflowScrolling: 'touch' }}>
            <div style={{ background: '#0b1b34', color: '#e2e8f0', borderRadius: 12, padding: 14, marginBottom: 16 }}>
                <div style={{ fontWeight: 700, fontSize: 17 }}>Auto Market Finder</div>
                <div style={{ fontSize: 13, color: '#94a3b8', margin: '4px 0 10px' }}>
                    Pick a bot. The scanner watches the markets and, when one looks good, sets the bot to that market.
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <label style={{ flex: 1, minWidth: 180 }}>
                        <div style={lbl}>BOT</div>
                        <select disabled={scanning} style={inp} value={finderBot} onChange={e => setFinderBot(e.target.value)}>
                            {bots.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                    </label>
                    <label style={{ flex: 1, minWidth: 220 }}>
                        <div style={lbl}>LOOK FOR</div>
                        <select disabled={scanning} style={inp} value={ruleId} onChange={e => setRuleId(e.target.value)}>
                            {RULES.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </select>
                    </label>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '10px 0' }}>
                    {MARKETS.map(([sym, name]) => (
                        <label key={sym} style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, background: selected.includes(sym) ? '#0284c7' : '#13294b' }}>
                            <input disabled={scanning} type='checkbox' checked={selected.includes(sym)} onChange={() => toggleMarket(sym)} style={{ marginRight: 4 }} />
                            {name}
                            {scanning && selected.includes(sym) ? ` · ${liveStreaks[sym] || 0}/${rule.streak}` : ''}
                        </label>
                    ))}
                </div>
                <label style={{ fontSize: 13, display: 'block', marginBottom: 10 }}>
                    <input disabled={scanning} type='checkbox' checked={autoRun} onChange={e => setAutoRun(e.target.checked)} style={{ marginRight: 6 }} />
                    Start the bot automatically when a market is found (off = it only loads, you press Run)
                </label>
                {!scanning ? (
                    <button onClick={startScan} style={{ padding: '10px 24px', border: 0, borderRadius: 8, background: '#0d9488', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Find market</button>
                ) : (
                    <button onClick={() => stopScan('Scan stopped.')} style={{ padding: '10px 24px', border: 0, borderRadius: 8, background: '#ef4444', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Stop scan</button>
                )}
                {finderMsg && <div style={{ marginTop: 8, fontSize: 13, color: '#fbbf24' }}>{finderMsg}</div>}
                <div style={{ marginTop: 8, fontSize: 11, color: '#64748b' }}>
                    The bot trades with the stake and settings saved inside it. A streak of digits does not change the odds of the next digit. Test on a Demo account first.
                </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                {CATEGORIES.map(c => (
                    <button key={c} onClick={() => setCat(c)} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: c === cat ? '#e0f2fe' : '#fff', color: '#0f172a', fontWeight: 600, cursor: 'pointer' }}>{c}</button>
                ))}
            </div>
            <input placeholder='Search bots...' value={q} onChange={e => setQ(e.target.value)} style={{ width: '100%', maxWidth: 520, padding: 10, borderRadius: 8, border: '1px solid #cbd5e1', marginBottom: 12, background: '#fff', color: '#0f172a' }} />
            {msg && <div style={{ color: '#f59e0b', marginBottom: 8 }}>{msg}</div>}
            {shown.length === 0 && <div>No bots in this category yet.</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,280px),1fr))', gap: 16 }}>
                {shown.map(b => (
                    <div key={b.id} style={{ background: '#fff', color: '#0f172a', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ fontWeight: 700, fontSize: 17 }}>{b.name}</div>
                        <div style={{ fontSize: 13, color: '#475569', flex: 1 }}>{b.description}</div>
                        <button onClick={() => { setMsg(''); loadBot(b); }} style={{ background: '#0284c7', color: '#fff', border: 0, borderRadius: 6, padding: '10px', fontWeight: 700, cursor: 'pointer' }}>LOAD FREE BOT</button>
                    </div>
                ))}
            </div>
        </div>
    );
};

const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: 1, color: '#94a3b8', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #1e3a5f', background: '#13294b', color: '#e2e8f0', fontSize: 14 };

export default TradingBots;

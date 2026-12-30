// @ts-nocheck
import React, { useEffect, useMemo, useState } from 'react';
import { load } from '@/external/bot-skeleton';
import { save_types } from '@/external/bot-skeleton/constants/save-type';

const CATEGORIES = ['Free Bots', 'Scalper Bots', 'SpeedBots', 'Calculator', 'Strategies'];

type Props = { onLoaded?: () => void };

const TradingBots = ({ onLoaded }: Props) => {
    const [bots, setBots] = useState<any[]>([]);
    const [cat, setCat] = useState('Free Bots');
    const [q, setQ] = useState('');
    const [msg, setMsg] = useState('');

    useEffect(() => {
        fetch('/bots/catalog.json')
            .then(r => r.json())
            .then(setBots)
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

    // Load a bot into Bot Builder
    const loadBot = async (bot: any) => {
        try {
            const res = await fetch(`/bots/${bot.file}`);
            if (!res.ok) throw new Error('missing');
            const xml = await res.text();
            onLoaded?.(); // switch to Bot Builder so the workspace exists
            const workspace = await waitForWorkspace();
            if (!workspace) {
                setMsg('Open Bot Builder once, then press Load again.');
                return;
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
        } catch {
            setMsg(`"${bot.name}" file is not uploaded yet. Add public/bots/${bot.file} to the repo.`);
        }
    };

    return (
        <div style={{ padding: '16px 16px 120px', color: 'var(--text-general)', height: 'calc(100vh - 200px)', overflowY: 'auto', boxSizing: 'border-box', WebkitOverflowScrolling: 'touch' }}>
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

export default TradingBots;

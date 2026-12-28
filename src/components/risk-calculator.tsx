import React, { useState } from 'react';

const box = { border: '1px solid var(--border-normal)', borderRadius: 8, background: 'var(--general-main-1)' };
const cell = { padding: '8px 10px', textAlign: 'right' as const, borderTop: '1px solid var(--border-normal)' };

const FIELDS = [
    ['capital', 'Capital (USD)'],
    ['percent', 'First stake (% of capital)'],
    ['multiplier', 'Multiply stake after a loss by'],
    ['losses', 'Losses in a row before stopping'],
    ['payout', 'Profit on a win (% of stake)'],
];

const RiskCalculator = () => {
    const [values, setValues] = useState<Record<string, string>>({
        capital: '', percent: '2', multiplier: '2', losses: '4', payout: '82',
    });
    const num = (key: string) => Math.max(0, Number(values[key]) || 0);
    const money = (x: number) => `${x.toFixed(2)} USD`;

    const capital = num('capital');
    const stake = (capital * num('percent')) / 100;
    let lost = 0;
    const steps = Array.from({ length: Math.min(15, Math.floor(num('losses'))) }, (_, i) => {
        const size = stake * Math.pow(num('multiplier'), i);
        const net = (size * num('payout')) / 100 - lost;
        lost += size;
        return { size, net, lost };
    });

    return (
        <div style={{ height: '75vh', overflowY: 'auto', padding: 16, color: 'var(--text-general)', fontSize: 14 }}>
            <div style={{ maxWidth: 640, margin: '0 auto', display: 'grid', gap: 12 }}>
                <h2 style={{ fontSize: 22, margin: 0 }}>Martingale calculator</h2>
                {FIELDS.map(([key, label]) => (
                    <label key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        {label}
                        <input
                            type='number'
                            min='0'
                            inputMode='decimal'
                            value={values[key]}
                            onChange={e => setValues({ ...values, [key]: e.target.value })}
                            style={{ ...box, color: 'inherit', padding: 10, width: 140 }}
                        />
                    </label>
                ))}
                <div style={{ ...box, padding: 14, display: 'grid', gap: 6, fontSize: 16 }}>
                    <div>First stake: <strong>{money(stake)}</strong></div>
                    <div>Take profit (5 × first stake): <strong>{money(stake * 5)}</strong></div>
                    <div>Stop loss (all losses added): <strong>{money(lost)}</strong></div>
                    {capital > 0 && <div>That is {((lost / capital) * 100).toFixed(1)}% of your capital.</div>}
                </div>
                {stake > 0 && (
                    <table style={{ ...box, width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr>
                                {['Trade', 'Stake', 'Net if it wins', 'Total lost if it loses'].map(h => (
                                    <th key={h} style={cell}>{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {steps.map((s, i) => (
                                <tr key={i}>
                                    <td style={cell}>{i + 1}</td>
                                    <td style={cell}>{money(s.size)}</td>
                                    <td style={{ ...cell, color: s.net < 0 ? '#ff444f' : '#00a79e' }}>{money(s.net)}</td>
                                    <td style={cell}>{money(s.lost)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                <p style={{ margin: 0 }}>Martingale does not improve your odds. A long losing run can cost far more than the small wins it collects.</p>
            </div>
        </div>
    );
};

export default RiskCalculator;

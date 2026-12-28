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

    const gold = '#d9a21b';
    const row = {
        ...box,
        border: `1px solid ${gold}`,
        display: 'flex',
        flexWrap: 'wrap' as const,
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
        padding: 16,
    };
    const field = ([key, label]: string[]) => (
        <label key={key} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            {label}
            <input
                type='number'
                min='0'
                inputMode='decimal'
                value={values[key]}
                onChange={e => setValues({ ...values, [key]: e.target.value })}
                style={{ ...box, color: 'inherit', padding: 10, width: 200 }}
            />
        </label>
    );

    return (
        <div style={{ height: '75vh', overflowY: 'auto', padding: 16, color: 'var(--text-general)', fontSize: 14 }}>
            <div style={{ ...box, border: `2px solid ${gold}`, borderRadius: 18, maxWidth: 680, margin: '0 auto', padding: 24, display: 'grid', gap: 14 }}>
                <h2 style={{ fontSize: 26, margin: 0, textAlign: 'center', color: gold }}>Martingale calculator</h2>
                {field(FIELDS[0])}
                {[
                    [`First stake (${num('percent')}% of capital)`, stake],
                    ['Take profit (5 × first stake)', stake * 5],
                    [`Stop loss (${steps.length} losses added)`, lost],
                ].map(([label, value]) => (
                    <div key={label as string} style={row}>
                        <span>{label}</span>
                        <strong style={{ fontSize: 18, color: gold }}>{money(value as number)}</strong>
                    </div>
                ))}
                {capital > 0 && <div>A full losing run costs {((lost / capital) * 100).toFixed(1)}% of your capital.</div>}
                <details>
                    <summary style={{ cursor: 'pointer' }}>Settings and trade-by-trade table</summary>
                    <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                        {FIELDS.slice(1).map(field)}
                        {stake > 0 && (
                            <div style={{ overflowX: 'auto' }}>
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
                            </div>
                        )}
                    </div>
                </details>
                <p style={{ margin: 0 }}>Martingale does not improve your odds. A long losing run can cost far more than the small wins it collects.</p>
            </div>
        </div>
    );
};

export default RiskCalculator;

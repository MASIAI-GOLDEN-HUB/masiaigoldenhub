import React, { useEffect, useState } from 'react';
import { executeTradeViaNormalBot } from '../../services/masiaiBotExecutionBridge';

export const ManualTrader: React.FC = () => {
  const [symbol, setSymbol] = useState('1HZ100V');
  const [contractType, setContractType] = useState<'DIGITOVER' | 'DIGITUNDER' | 'DIGITMATCH' | 'DIGITDIFF'>('DIGITOVER');
  const [selectedDigit, setSelectedDigit] = useState<number>(7);
  const [stake, setStake] = useState<number>(10);
  const [ticks, setTicks] = useState<number>(1);
  const [lastPrice, setLastPrice] = useState<string>('2321.77');
  const [digitCounts, setDigitCounts] = useState<number[]>([91, 100, 85, 99, 96, 103, 97, 121, 96, 112]);
  const [status, setStatus] = useState<string>('Ready to execute manual trade via bot section.');
  const [busy, setBusy] = useState<boolean>(false);

  useEffect(() => {
    const ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');
    ws.onopen = () => {
      ws.send(JSON.stringify({ ticks_history: symbol, count: 1000, end: 'latest', style: 'ticks' }));
      ws.send(JSON.stringify({ ticks: symbol, subscribe: 1 }));
    };
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.msg_type === 'history' && Array.isArray(data.history?.prices)) {
        const counts = Array(10).fill(0);
        (data.history.prices as number[]).forEach((p) => {
          const d = Number(Number(p).toFixed(2).slice(-1));
          counts[d] += 1;
        });
        setDigitCounts(counts);
      } else if (data.msg_type === 'tick' && data.tick) {
        const priceStr = Number(data.tick.quote).toFixed(2);
        const d = Number(priceStr.slice(-1));
        setLastPrice(priceStr);
        setDigitCounts((prev) => {
          const next = [...prev];
          next[d] = (next[d] || 0) + 1;
          return next;
        });
      }
    };
    return () => ws.close();
  }, [symbol]);

  const totalTicks = digitCounts.reduce((a, b) => a + b, 0) || 1000;
  const maxVal = Math.max(...digitCounts);
  const minVal = Math.min(...digitCounts);
  const currentLastDigit = Number(lastPrice.slice(-1));

  const handleTakeTrade = async () => {
    setBusy(true);
    setStatus(`Routing ${contractType} (${selectedDigit}) on ${symbol} through bot runner...`);
    const res = await executeTradeViaNormalBot({
      source: 'manual_trader',
      symbol,
      contractType,
      barrier: selectedDigit,
      stake,
      duration: ticks,
      durationUnit: 't',
    });
    setStatus(res.message);
    setBusy(false);
  };

  return (
    <div style={{ padding: 16, maxWidth: '100%' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
            <div>
              <strong>Live Market</strong>
              <div style={{ fontSize: 13, color: '#059669', fontWeight: 700 }}>{lastPrice}</div>
            </div>
            <select value={symbol} onChange={(e) => setSymbol(e.target.value)} style={{ padding: 6, borderRadius: 6 }}>
              <option value="1HZ100V">Volatility 100 (1s) Index</option>
              <option value="1HZ75V">Volatility 75 (1s) Index</option>
              <option value="R_25">Volatility 25 Index</option>
              <option value="R_100">Volatility 100 Index</option>
            </select>
          </div>

          <div className="masiai-digits-grid" style={{ marginTop: 14 }}>
            {digitCounts.map((count, digit) => {
              const pct = ((count / totalTicks) * 100).toFixed(1);
              const classes = [
                'masiai-digit-circle',
                count === maxVal ? 'is-high' : '',
                count === minVal ? 'is-low' : '',
                selectedDigit === digit ? 'is-selected' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <div key={digit} className="masiai-digit-cell">
                  {currentLastDigit === digit && <span style={{ fontSize: 10, color: '#2563eb' }}>▼</span>}
                  <button type="button" className={classes} onClick={() => setSelectedDigit(digit)}>
                    <span>{digit}</span>
                    <span style={{ fontSize: 10, fontWeight: 600 }}>{pct}%</span>
                  </button>
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 12, fontSize: 12, color: '#475569' }}>{status}</div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>Bot Trade Execution</div>
          <label style={{ display: 'block', fontSize: 12, marginBottom: 8 }}>
            Trade Type
            <select
              value={contractType}
              onChange={(e) => setContractType(e.target.value as typeof contractType)}
              style={{ width: '100%', padding: 8, borderRadius: 6, marginTop: 4 }}
            >
              <option value="DIGITOVER">Over</option>
              <option value="DIGITUNDER">Under</option>
              <option value="DIGITMATCH">Matches</option>
              <option value="DIGITDIFF">Differs</option>
            </select>
          </label>
          <label style={{ display: 'block', fontSize: 12, marginBottom: 8 }}>
            Target Digit (0–9): <strong>{selectedDigit}</strong>
            <input
              type="range"
              min={0}
              max={9}
              value={selectedDigit}
              onChange={(e) => setSelectedDigit(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </label>
          <label style={{ display: 'block', fontSize: 12, marginBottom: 8 }}>
            Ticks
            <input
              type="number"
              min={1}
              max={10}
              value={ticks}
              onChange={(e) => setTicks(Number(e.target.value) || 1)}
              style={{ width: '100%', padding: 8, borderRadius: 6, marginTop: 4 }}
            />
          </label>
          <label style={{ display: 'block', fontSize: 12, marginBottom: 12 }}>
            Stake (USD)
            <input
              type="number"
              min={0.35}
              step={0.5}
              value={stake}
              onChange={(e) => setStake(Number(e.target.value) || 10)}
              style={{ width: '100%', padding: 8, borderRadius: 6, marginTop: 4 }}
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={handleTakeTrade}
            style={{
              width: '100%',
              padding: 12,
              borderRadius: 8,
              border: 'none',
              background: '#0d9488',
              color: '#ffffff',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {busy ? 'Executing on Bot...' : `Execute on Bot (${selectedDigit})`}
          </button>
        </div>
      </div>
    </div>
  );
};

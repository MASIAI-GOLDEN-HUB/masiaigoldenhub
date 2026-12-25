import React, { useEffect, useRef, useState } from 'react';
import { executeTradeViaNormalBot } from '../../services/masiaiBotExecutionBridge';

interface ProStrategy {
  id: string;
  name: string;
  subtitle: string;
  contractType: 'DIGITOVER' | 'DIGITUNDER';
  barrier: number;
  streakTarget: number;
  predicate: (lastDigit: number) => boolean;
}

const PRO_STRATEGIES: ProStrategy[] = [
  {
    id: 'over-1-pro',
    name: 'Over 1 Pro',
    subtitle: 'Waits for 3 digits at or below 1',
    contractType: 'DIGITOVER',
    barrier: 1,
    streakTarget: 3,
    predicate: (d) => d <= 1,
  },
  {
    id: 'under-8-pro',
    name: 'Under 8 Pro',
    subtitle: 'Waits for 3 digits at or above 8',
    contractType: 'DIGITUNDER',
    barrier: 8,
    streakTarget: 3,
    predicate: (d) => d >= 8,
  },
  {
    id: 'over-2-pro',
    name: 'Over 2 Pro',
    subtitle: 'Waits for 4 digits at or below 2',
    contractType: 'DIGITOVER',
    barrier: 2,
    streakTarget: 4,
    predicate: (d) => d <= 2,
  },
  {
    id: 'under-7-pro',
    name: 'Under 7 Pro',
    subtitle: 'Waits for 4 digits at or above 7',
    contractType: 'DIGITUNDER',
    barrier: 7,
    streakTarget: 4,
    predicate: (d) => d >= 7,
  },
  {
    id: 'over-3-pro',
    name: 'Over 3 Pro',
    subtitle: 'Waits for 5 digits at or below 3',
    contractType: 'DIGITOVER',
    barrier: 3,
    streakTarget: 5,
    predicate: (d) => d <= 3,
  },
  {
    id: 'under-6-pro',
    name: 'Under 6 Pro',
    subtitle: 'Waits for 5 digits at or above 6',
    contractType: 'DIGITUNDER',
    barrier: 6,
    streakTarget: 5,
    predicate: (d) => d >= 6,
  },
];

const MARKETS = ['1HZ100V', '1HZ75V', '1HZ50V', 'R_75', 'R_100'];

export const ProAI: React.FC = () => {
  const [activeStrategy, setActiveStrategy] = useState<ProStrategy | null>(null);
  const [stake, setStake] = useState<number>(1);
  const [martingale, setMartingale] = useState<number>(2.1);
  const [autoExecute, setAutoExecute] = useState<boolean>(true);
  const [streaks, setStreaks] = useState<Record<string, { count: number; lastDigit: number }>>({});
  const [statusLog, setStatusLog] = useState<string>(
    'Select OPEN on a Pro AI strategy to scan markets and execute on bot.'
  );
  const executingRef = useRef<boolean>(false);
  const currentStakeRef = useRef<number>(1);
  const streaksRef = useRef<Record<string, { count: number; lastDigit: number }>>({});

  useEffect(() => {
    currentStakeRef.current = stake;
  }, [stake]);

  useEffect(() => {
    if (!activeStrategy) return;
    streaksRef.current = {};
    const ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');

    ws.onopen = () => {
      MARKETS.forEach((symbol) => {
        ws.send(JSON.stringify({ ticks: symbol, subscribe: 1 }));
      });
    };

    ws.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.msg_type !== 'tick' || !data.tick) return;
        const symbol: string = data.tick.symbol;
        const quoteStr: string = Number(data.tick.quote).toFixed(2);
        const lastDigit = Number(quoteStr.slice(-1));

        const prevEntry = streaksRef.current[symbol] || { count: 0, lastDigit };
        const matchedCount = activeStrategy.predicate(lastDigit) ? prevEntry.count + 1 : 0;
        streaksRef.current = {
          ...streaksRef.current,
          [symbol]: { count: matchedCount, lastDigit },
        };
        setStreaks({ ...streaksRef.current });

        if (matchedCount >= activeStrategy.streakTarget && autoExecute && !executingRef.current) {
          executingRef.current = true;
          setStatusLog(`Trigger hit on ${symbol} (${activeStrategy.name}) — executing via bot engine...`);
          const res = await executeTradeViaNormalBot({
            source: 'pro_ai',
            symbol,
            contractType: activeStrategy.contractType,
            barrier: activeStrategy.barrier,
            stake: currentStakeRef.current,
            duration: 1,
            durationUnit: 't',
            martingaleMultiplier: martingale,
          });
          setStatusLog(res.message);
          if (res.ok) {
            currentStakeRef.current = stake;
          } else {
            currentStakeRef.current = Number((currentStakeRef.current * martingale).toFixed(2));
          }
          streaksRef.current = {
            ...streaksRef.current,
            [symbol]: { count: 0, lastDigit },
          };
          setStreaks({ ...streaksRef.current });
          executingRef.current = false;
        }
      } catch {
        executingRef.current = false;
      }
    };

    return () => {
      ws.close();
    };
  }, [activeStrategy, autoExecute, martingale, stake]);

  return (
    <div style={{ padding: 16, maxWidth: '100%' }}>
      <div
        style={{
          background: 'linear-gradient(135deg, #07132a 0%, #0d2247 100%)',
          color: '#ffffff',
          borderRadius: 12,
          padding: 20,
          border: '1px solid #1e3a6e',
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: '#f59e0b' }}>
          AUTOMATED DIGIT ENTRIES • MASIAI GOLDEN HUB
        </div>
        <h2 style={{ margin: '6px 0', fontSize: 28 }}>Pro AI</h2>
        <p style={{ margin: '0 0 18px', color: '#cbd5e1' }}>
          Select a strategy, open the live scanner, and execute trades through your bot when a market matches.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
            gap: 14,
          }}
        >
          {PRO_STRATEGIES.map((strategy) => {
            const isOpen = activeStrategy?.id === strategy.id;
            return (
              <div
                key={strategy.id}
                style={{
                  background: isOpen ? '#122c5c' : '#091936',
                  border: `1px solid ${isOpen ? '#f59e0b' : '#1e3a6e'}`,
                  borderRadius: 10,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 18 }}>{strategy.name}</div>
                  <div style={{ color: '#94a3b8', fontSize: 13, marginTop: 4 }}>{strategy.subtitle}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStrategy(strategy);
                    setStreaks({});
                    setStatusLog(`Opened ${strategy.name}. Scanning volatility markets...`);
                  }}
                  style={{
                    alignSelf: 'flex-end',
                    background: 'transparent',
                    border: 'none',
                    color: '#38bdf8',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    cursor: 'pointer',
                  }}
                >
                  {isOpen ? 'ACTIVE' : 'OPEN'}
                </button>
              </div>
            );
          })}
        </div>

        {activeStrategy && (
          <div
            style={{
              marginTop: 18,
              background: '#061024',
              border: '1px solid #1e3a6e',
              borderRadius: 10,
              padding: 14,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <strong>{activeStrategy.name}</strong> • Stake ${stake} • Martingale {martingale}x
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ fontSize: 13 }}>
                  Stake:{' '}
                  <input
                    type="number"
                    min={0.35}
                    step={0.1}
                    value={stake}
                    onChange={(e) => setStake(Number(e.target.value) || 1)}
                    style={{ width: 72, color: '#0f172a', borderRadius: 4, padding: '2px 6px' }}
                  />
                </label>
                <label style={{ fontSize: 13 }}>
                  Martingale:{' '}
                  <input
                    type="number"
                    min={1}
                    step={0.1}
                    value={martingale}
                    onChange={(e) => setMartingale(Number(e.target.value) || 2.1)}
                    style={{ width: 68, color: '#0f172a', borderRadius: 4, padding: '2px 6px' }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setAutoExecute((v) => !v)}
                  style={{
                    background: autoExecute ? '#10b981' : '#475569',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 6,
                    padding: '6px 10px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {autoExecute ? 'Auto Bot Trade: ON' : 'Auto Bot Trade: OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStrategy(null)}
                  style={{
                    background: '#1e293b',
                    color: '#fff',
                    border: '1px solid #475569',
                    borderRadius: 6,
                    padding: '6px 10px',
                    cursor: 'pointer',
                  }}
                >
                  Close
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {MARKETS.map((m) => {
                const st = streaks[m] || { count: 0, lastDigit: 0 };
                return (
                  <span
                    key={m}
                    style={{
                      background: '#0f254a',
                      border: '1px solid #254b8a',
                      borderRadius: 6,
                      padding: '4px 10px',
                      fontSize: 12,
                    }}
                  >
                    {m}: {st.count}/{activeStrategy.streakTarget} (Last: {st.lastDigit})
                  </span>
                );
              })}
            </div>

            <div style={{ marginTop: 10, fontSize: 13, color: '#fbbf24' }}>{statusLog}</div>
          </div>
        )}
      </div>
    </div>
  );
};

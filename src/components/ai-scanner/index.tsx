import React, { useState } from 'react';
import { executeTradeViaNormalBot } from '../../services/masiaiBotExecutionBridge';

type ScannerMode = 'O1_U8' | 'O2_U7' | 'O3_U6';

interface ScanMatch {
  symbol: string;
  marketLabel: string;
  contractType: 'DIGITOVER' | 'DIGITUNDER';
  barrier: number;
  tradeTypeLabel: string;
  score: number;
}

const CANDIDATE_MARKETS: Array<{ symbol: string; label: string }> = [
  { symbol: '1HZ100V', label: 'Volatility 100 (1s) Index' },
  { symbol: '1HZ75V', label: 'Volatility 75 (1s) Index' },
  { symbol: '1HZ50V', label: 'Volatility 50 (1s) Index' },
  { symbol: 'R_75', label: 'Volatility 75 Index' },
  { symbol: 'R_100', label: 'Volatility 100 Index' },
];

export const AIScanner: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<ScannerMode>('O1_U8');
  const [ticksWindow] = useState<number>(3000);
  const [stake, setStake] = useState<number>(1);
  const [scanning, setScanning] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [scanNote, setScanNote] = useState('Not scanned yet');
  const [match, setMatch] = useState<ScanMatch | null>(null);

  const modeLabel = mode === 'O1_U8' ? 'O1 / U8' : mode === 'O2_U7' ? 'O2 / U7' : 'O3 / U6';

  const runMarketScan = async () => {
    setScanning(true);
    setScanNote(`Scanning ${CANDIDATE_MARKETS.length} markets across ${ticksWindow} ticks...`);

    const ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');
    const countsBySymbol: Record<string, number[]> = {};
    CANDIDATE_MARKETS.forEach((m) => {
      countsBySymbol[m.symbol] = Array(10).fill(0);
    });

    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(() => resolve(), 3500);
      ws.onopen = () => {
        CANDIDATE_MARKETS.forEach((m) => {
          ws.send(
            JSON.stringify({
              ticks_history: m.symbol,
              count: Math.min(Math.max(ticksWindow, 50), 5000),
              end: 'latest',
              style: 'ticks',
            })
          );
        });
      };
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.msg_type === 'history' && data.history?.prices && data.echo_req?.ticks_history) {
          const sym = data.echo_req.ticks_history as string;
          const digits = (data.history.prices as number[]).map((p) =>
            Number(Number(p).toFixed(2).slice(-1))
          );
          const arr = Array(10).fill(0);
          digits.forEach((d) => {
            arr[d] += 1;
          });
          countsBySymbol[sym] = arr;
          if (Object.values(countsBySymbol).every((a) => a.some((n) => n > 0))) {
            window.clearTimeout(timeout);
            resolve();
          }
        }
      };
    });

    try {
      ws.close();
    } catch {
      // ignore
    }

    let best: ScanMatch | null = null;
    for (const m of CANDIDATE_MARKETS) {
      const dist = countsBySymbol[m.symbol] || Array(10).fill(0);
      const total = dist.reduce((a, b) => a + b, 0) || 1;
      const lowPct =
        mode === 'O1_U8'
          ? ((dist[0] + dist[1]) / total) * 100
          : mode === 'O2_U7'
          ? ((dist[0] + dist[1] + dist[2]) / total) * 100
          : ((dist[0] + dist[1] + dist[2] + dist[3]) / total) * 100;
      const highPct =
        mode === 'O1_U8'
          ? ((dist[8] + dist[9]) / total) * 100
          : mode === 'O2_U7'
          ? ((dist[7] + dist[8] + dist[9]) / total) * 100
          : ((dist[6] + dist[7] + dist[8] + dist[9]) / total) * 100;

      const candidate: ScanMatch =
        lowPct >= highPct
          ? {
              symbol: m.symbol,
              marketLabel: m.label,
              contractType: 'DIGITOVER',
              barrier: mode === 'O1_U8' ? 1 : mode === 'O2_U7' ? 2 : 3,
              tradeTypeLabel: mode === 'O1_U8' ? 'Over 1' : mode === 'O2_U7' ? 'Over 2' : 'Over 3',
              score: Number(lowPct.toFixed(1)),
            }
          : {
              symbol: m.symbol,
              marketLabel: m.label,
              contractType: 'DIGITUNDER',
              barrier: mode === 'O1_U8' ? 8 : mode === 'O2_U7' ? 7 : 6,
              tradeTypeLabel: mode === 'O1_U8' ? 'Under 8' : mode === 'O2_U7' ? 'Under 7' : 'Under 6',
              score: Number(highPct.toFixed(1)),
            };

      if (!best || candidate.score > best.score) {
        best = candidate;
      }
    }

    setMatch(best);
    setScanNote(
      best
        ? `Best match found: ${best.marketLabel} (${best.tradeTypeLabel}, ${best.score}% frequency)`
        : 'No market match found'
    );
    setScanning(false);
  };

  const handleLoadAndExecuteOnBot = async () => {
    const target = match || {
      symbol: '1HZ100V',
      marketLabel: 'Volatility 100 (1s) Index',
      contractType: 'DIGITOVER' as const,
      barrier: mode === 'O1_U8' ? 1 : mode === 'O2_U7' ? 2 : 3,
      tradeTypeLabel: mode === 'O1_U8' ? 'Over 1' : mode === 'O2_U7' ? 'Over 2' : 'Over 3',
      score: 20,
    };

    setExecuting(true);
    setScanNote(`Executing ${target.tradeTypeLabel} on ${target.symbol} through normal bot...`);
    const res = await executeTradeViaNormalBot({
      source: 'ai_scanner',
      symbol: target.symbol,
      contractType: target.contractType,
      barrier: target.barrier,
      stake,
      duration: 1,
      durationUnit: 't',
    });
    setScanNote(res.message);
    setExecuting(false);
  };

  return (
    <>
      <button type="button" className="masiai-floating-ai-btn" onClick={() => setIsOpen(true)}>
        <img
          src="/masiai-logo.jpg"
          alt="AI Scanner"
          style={{ width: 22, height: 22, borderRadius: '50%', objectFit: 'cover' }}
        />
        <span>AI Scanner</span>
        <span style={{ fontSize: 11, color: '#fbbf24' }}>Click to analyze</span>
      </button>

      {isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.72)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 12,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 520,
              background: '#ffffff',
              borderRadius: 14,
              overflow: 'hidden',
              boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, #07132a 0%, #0b2554 100%)',
                color: '#ffffff',
                padding: 18,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 15 }}>Entry Scanner</strong>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: 20, cursor: 'pointer' }}
                >
                  ×
                </button>
              </div>
              <div
                style={{
                  display: 'inline-block',
                  marginTop: 8,
                  background: 'rgba(56, 189, 248, 0.2)',
                  color: '#7dd3fc',
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 999,
                }}
              >
                + RECOVERY ENGINE
              </div>
              <h3 style={{ margin: '8px 0 4px', fontSize: 22 }}>Digits Scanner</h3>
              <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                Scans Over/Under patterns with recovery confirmation and executes on normal bot.
              </div>
            </div>

            <div style={{ padding: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
                {(
                  [
                    ['O1_U8', 'Over1 / Under8'],
                    ['O2_U7', 'Over2 / Under7'],
                    ['O3_U6', 'Over3 / Under6'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMode(key)}
                    style={{
                      padding: '8px 6px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      background: mode === key ? '#0284c7' : '#f8fafc',
                      color: mode === key ? '#ffffff' : '#0f172a',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700 }}>SCAN DEPTH</div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{ticksWindow}</div>
                </div>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700 }}>MODE</div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{modeLabel}</div>
                </div>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 8 }}>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700 }}>STAKE ($)</div>
                  <input
                    type="number"
                    min={0.35}
                    step={0.1}
                    value={stake}
                    onChange={(e) => setStake(Number(e.target.value) || 1)}
                    style={{ width: '100%', fontWeight: 800, fontSize: 14, border: 'none', background: 'transparent' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 10 }}>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700 }}>SELECTED MARKET</div>
                  <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                    {match ? match.marketLabel : 'Scan to find the best market'}
                  </div>
                </div>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 10 }}>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700 }}>TRADE TYPE</div>
                  <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                    {match ? `${match.tradeTypeLabel} (${match.symbol})` : 'Waiting for scan'}
                  </div>
                </div>
              </div>

              <div style={{ fontSize: 12, color: '#334155', marginBottom: 14 }}>{scanNote}</div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={runMarketScan}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#0284c7',
                    color: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {scanning ? 'Scanning...' : 'Scan Markets'}
                </button>
                <button
                  type="button"
                  disabled={executing}
                  onClick={handleLoadAndExecuteOnBot}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#0f172a',
                    color: '#ffffff',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {executing ? 'Executing...' : 'Load Scanner Bot'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

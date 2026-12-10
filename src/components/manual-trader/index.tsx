import React, { useEffect, useRef, useState } from 'react';
import { executeTradeViaNormalBot } from '../../services/masiaiBotExecutionBridge';

export interface MasiaiScannerSignal {
  symbol: string;
  contractType: 'DIGITOVER' | 'DIGITUNDER' | 'DIGITMATCH' | 'DIGITDIFF';
  barrier: number;
  stake?: number;
  ticks?: number;
  autoExecute?: boolean;
  confidence?: number;
}

const getLastDigit = (quote: number | string, decimals: number): number => {
  const fixed = Number(quote).toFixed(Math.max(0, decimals));
  return Number(fixed.slice(-1)) || 0;
};

export const ManualTrader: React.FC = () => {
  const [symbol, setSymbol] = useState('1HZ100V');
  const [contractType, setContractType] = useState<'DIGITOVER' | 'DIGITUNDER' | 'DIGITMATCH' | 'DIGITDIFF'>('DIGITOVER');
  const [selectedDigit, setSelectedDigit] = useState<number>(4);
  const [stake, setStake] = useState<number>(10);
  const [ticks, setTicks] = useState<number>(1);
  const [lastPrice, setLastPrice] = useState<string>('2321.77');
  const [digitCounts, setDigitCounts] = useState<number[]>([91, 100, 85, 99, 96, 103, 97, 121, 96, 112]);
  const [status, setStatus] = useState<string>('Ready to execute manual trade via bot section.');
  const [busy, setBusy] = useState<boolean>(false);
  const [scannerSync, setScannerSync] = useState<boolean>(true);

  const rollingDigitsRef = useRef<number[]>([]);
  const lastAutoTriggerRef = useRef<number>(0);
  const pipSizeRef = useRef<number>(2);

  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let ws: WebSocket | null = null;

    const connect = () => {
      if (!active) return;
      const socket = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');
      ws = socket;

      socket.onopen = () => {
        if (!active) return;
        socket.send(JSON.stringify({ ticks_history: symbol, count: 1000, end: 'latest', style: 'ticks' }));
        socket.send(JSON.stringify({ ticks: symbol, subscribe: 1 }));
      };

      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const data = JSON.parse(event.data);
          if (typeof data.pip_size === 'number') {
            pipSizeRef.current = data.pip_size;
          } else if (typeof data.tick?.pip_size === 'number') {
            pipSizeRef.current = data.tick.pip_size;
          }

          const decimals = pipSizeRef.current;

          if (data.msg_type === 'history' && Array.isArray(data.history?.prices)) {
            const counts = Array(10).fill(0);
            const digits: number[] = [];
            (data.history.prices as (number | string)[]).forEach((p) => {
              const d = getLastDigit(p, decimals);
              counts[d] += 1;
              digits.push(d);
            });
            const trimmed = digits.slice(-1000);
            rollingDigitsRef.current = trimmed;
            const trimmedCounts = Array(10).fill(0);
            trimmed.forEach((d) => {
              trimmedCounts[d] += 1;
            });
            setDigitCounts(trimmedCounts);
            if (data.history.prices.length > 0) {
              setLastPrice(Number(data.history.prices[data.history.prices.length - 1]).toFixed(Math.max(0, decimals)));
            }
          } else if (data.msg_type === 'tick' && data.tick?.quote !== undefined) {
            const priceStr = Number(data.tick.quote).toFixed(Math.max(0, decimals));
            const d = getLastDigit(data.tick.quote, decimals);
            setLastPrice(priceStr);
            setDigitCounts((prev) => {
              const next = [...prev];
              if (rollingDigitsRef.current.length >= 1000) {
                const oldest = rollingDigitsRef.current.shift();
                if (oldest !== undefined && next[oldest] > 0) next[oldest] -= 1;
              }
              rollingDigitsRef.current.push(d);
              next[d] = (next[d] || 0) + 1;
              return next;
            });
          }
        } catch {
          // ignore malformed frames
        }
      };

      socket.onclose = () => {
        if (!active) return;
        reconnectTimer = setTimeout(connect, 2000);
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [symbol]);

  const runTrade = async (params: {
    targetSymbol: string;
    targetContract: 'DIGITOVER' | 'DIGITUNDER' | 'DIGITMATCH' | 'DIGITDIFF';
    targetDigit: number;
    targetStake: number;
    targetTicks: number;
    origin: string;
  }) => {
    if (busy) return;
    setBusy(true);
    setStatus(`Routing ${params.targetContract} (${params.targetDigit}) on ${params.targetSymbol} through bot runner...`);
    try {
      const res = await executeTradeViaNormalBot({
        source: params.origin,
        symbol: params.targetSymbol,
        contractType: params.targetContract,
        barrier: params.targetDigit,
        stake: params.targetStake,
        duration: params.targetTicks,
        durationUnit: 't',
      });
      setStatus(res.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onScannerSignal = (e: Event) => {
      if (!scannerSync) return;
      const sig = (e as CustomEvent<MasiaiScannerSignal>).detail;
      if (!sig) return;

      setSymbol(sig.symbol);
      setContractType(sig.contractType);
      setSelectedDigit(sig.barrier);
      const nextStake = sig.stake ?? stake;
      const nextTicks = sig.ticks ?? ticks;
      if (sig.stake) setStake(sig.stake);
      if (sig.ticks) setTicks(sig.ticks);

      const now = Date.now();
      if (sig.autoExecute && !busy && now - lastAutoTriggerRef.current > 3000) {
        lastAutoTriggerRef.current = now;
        runTrade({
          targetSymbol: sig.symbol,
          targetContract: sig.contractType,
          targetDigit: sig.barrier,
          targetStake: nextStake,
          targetTicks: nextTicks,
          origin: 'ai_scanner_manual_bridge',
        });
      } else {
        setStatus(`AI Scanner armed: ${sig.symbol} ${sig.contractType} (${sig.barrier})`);
      }
    };

    window.addEventListener('masiai:scanner-signal', onScannerSignal);
    return () => window.removeEventListener('masiai:scanner-signal', onScannerSignal);
  }, [scannerSync, busy, stake, ticks]);

  const totalTicks = digitCounts.reduce((a, b) => a + b, 0) || 1000;
  const maxVal = Math.max(...digitCounts);
  const minVal = Math.min(...digitCounts);
  const currentLastDigit = Number(lastPrice.slice(-1));

  const handleTakeTrade = () =>
    runTrade({
      targetSymbol: symbol,
      targetContract: contractType,
      targetDigit: selectedDigit,
      targetStake: stake,
      targetTicks: ticks,
      origin: 'manual_trader',
    });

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

          <div
            className="masiai-digits-grid"
            style={{
              marginTop: 14,
              display: 'grid',
              gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
              gap: 8,
            }}
          >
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
                <div key={digit} className="masiai-digit-cell" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  {currentLastDigit === digit && <span style={{ fontSize: 10, color: '#2563eb' }}>▼</span>}
                  <button
                    type="button"
                    className={classes}
                    onClick={() => setSelectedDigit(digit)}
                    style={{
                      width: '100%',
                      padding: '8px 4px',
                      borderRadius: 10,
                      border: selectedDigit === digit ? '2px solid #0d9488' : '1px solid #cbd5e1',
                      background: selectedDigit === digit ? '#ccfbf1' : '#f8fafc',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ fontWeight: 800 }}>{digit}</span>
                    <span style={{ fontSize: 10, fontWeight: 600 }}>{pct}%</span>
                  </button>
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 12, fontSize: 12, color: '#475569' }}>{status}</div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontWeight: 700 }}>Bot Trade Execution</span>
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
              <input type="checkbox" checked={scannerSync} onChange={(e) => setScannerSync(e.target.checked)} />
              AI Scanner Sync
            </label>
          </div>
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

export default ManualTrader;

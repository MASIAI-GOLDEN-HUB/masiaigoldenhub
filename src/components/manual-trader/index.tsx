import React, { useEffect, useMemo, useState } from 'react';
import { executeTradeViaNormalBot } from '../../services/masiaiBotExecutionBridge';

export interface MasiaiScannerSignal {
  symbol: string;
  contractType: 'DIGITOVER' | 'DIGITUNDER' | 'DIGITMATCH' | 'DIGITDIFF' | 'DIGITEVEN' | 'DIGITODD';
  barrier?: number;
  stake?: number;
  ticks?: number;
  autoExecute?: boolean;
  confidence?: number;
}

type TradeMode = 'EVEN_ODD' | 'OVER_UNDER' | 'MATCHES_DIFFERS';
type ContractKind = 'DIGITOVER' | 'DIGITUNDER' | 'DIGITMATCH' | 'DIGITDIFF' | 'DIGITEVEN' | 'DIGITODD';
type CategoryTab = 'All' | 'Multipliers' | 'Options' | 'Accumulators';

type TickPoint = {
  quote: number;
  digit: number;
  epoch: number;
};

type TradeOptionItem = {
  id: string;
  label: string;
  section: 'Digits' | 'Touch & No Touch' | 'Vanillas' | 'Turbos' | 'Accumulators';
  category: Exclude<CategoryTab, 'All'>;
  mode?: TradeMode;
  badge?: string;
};

const WS_URLS = [
  'wss://api.derivws.com/trading/v1/options/ws/public',
  'wss://ws.derivws.com/websockets/v3?app_id=1089',
];

const TRADE_OPTIONS: TradeOptionItem[] = [
  { id: 'over_under', label: 'Over/Under', section: 'Digits', category: 'Options', mode: 'OVER_UNDER' },
  { id: 'even_odd', label: 'Even/Odd', section: 'Digits', category: 'Options', mode: 'EVEN_ODD' },
  { id: 'matches_differs', label: 'Matches/Differs', section: 'Digits', category: 'Options', mode: 'MATCHES_DIFFERS' },
  { id: 'touch_no_touch', label: 'Touch/No Touch', section: 'Touch & No Touch', category: 'Options' },
  { id: 'accumulators', label: 'Accumulators', section: 'Accumulators', category: 'Accumulators', badge: 'NEW' },
  { id: 'call_put', label: 'Call/Put', section: 'Vanillas', category: 'Options', badge: 'NEW' },
  { id: 'turbos', label: 'Turbos', section: 'Turbos', category: 'Options', badge: 'NEW' },
];

const SYMBOLS = [
  { value: '1HZ100V', label: 'Volatility 100 (1s) Index' },
  { value: '1HZ75V', label: 'Volatility 75 (1s) Index' },
  { value: '1HZ50V', label: 'Volatility 50 (1s) Index' },
  { value: '1HZ25V', label: 'Volatility 25 (1s) Index' },
  { value: '1HZ10V', label: 'Volatility 10 (1s) Index' },
  { value: 'R_100', label: 'Volatility 100 Index' },
  { value: 'R_75', label: 'Volatility 75 Index' },
  { value: 'R_50', label: 'Volatility 50 Index' },
  { value: 'R_25', label: 'Volatility 25 Index' },
  { value: 'R_10', label: 'Volatility 10 Index' },
];

const toPipFormatted = (quote: number | string, decimals: number): string =>
  Number(quote).toFixed(Math.max(0, decimals));

const getLastDigit = (quote: number | string, decimals: number): number => {
  const fixed = toPipFormatted(quote, decimals);
  return Number(fixed.slice(-1)) || 0;
};

export const ManualTrader: React.FC = () => {
  const [symbol, setSymbol] = useState<string>('1HZ100V');
  const [tradeMode, setTradeMode] = useState<TradeMode>('OVER_UNDER');
  const [selectedDigit, setSelectedDigit] = useState<number>(5);
  const [stake, setStake] = useState<number>(10);
  const [ticksCount, setTicksCount] = useState<number>(5);
  const [currency, setCurrency] = useState<string>('USD');
  const [ticks, setTicks] = useState<TickPoint[]>([]);
  const [pipSize, setPipSize] = useState<number>(2);
  const [status, setStatus] = useState<string>('Connecting...');
  const [busy, setBusy] = useState<boolean>(false);
  const [scannerSync, setScannerSync] = useState<boolean>(true);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [pickerTab, setPickerTab] = useState<CategoryTab>('All');
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 640 : false
  );

  const lastAutoTriggerRef = React.useRef<number>(0);
  const pickerRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 640);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!pickerOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [pickerOpen]);

  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let ws: WebSocket | null = null;
    let urlIndex = 0;

    setTicks([]);
    setStatus('Connecting...');

    const connect = () => {
      if (!active) return;
      let opened = false;
      const socket = new WebSocket(WS_URLS[urlIndex]);
      ws = socket;

      socket.onopen = () => {
        if (!active) return;
        opened = true;
        setStatus('Live');
        socket.send(
          JSON.stringify({
            ticks_history: symbol,
            end: 'latest',
            count: 1000,
            style: 'ticks',
            subscribe: 1,
          })
        );
      };

      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const data = JSON.parse(event.data);
          if (data.error) {
            setStatus(`Error: ${data.error.message}`);
            return;
          }

          const decimals =
            typeof data.pip_size === 'number'
              ? data.pip_size
              : typeof data.tick?.pip_size === 'number'
                ? data.tick.pip_size
                : pipSize;
          setPipSize(decimals);

          if (data.msg_type === 'history' && Array.isArray(data.history?.prices)) {
            const prices: number[] = (data.history.prices as (number | string)[]).map((p) => Number(p));
            const times: number[] = Array.isArray(data.history?.times) ? data.history.times : [];
            const historyPoints: TickPoint[] = prices.slice(-1000).map((q, idx) => ({
              quote: q,
              digit: getLastDigit(q, decimals),
              epoch: times[idx] ?? Date.now() / 1000 + idx,
            }));
            setTicks(historyPoints);
          } else if (data.msg_type === 'tick' && data.tick?.quote !== undefined) {
            const q = Number(data.tick.quote);
            const point: TickPoint = {
              quote: q,
              digit: getLastDigit(q, decimals),
              epoch: Number(data.tick.epoch) || Math.floor(Date.now() / 1000),
            };
            setTicks((prev) => [...prev.slice(-999), point]);
          }
        } catch {
          // ignore malformed frames
        }
      };

      socket.onerror = () => {
        if (active) setStatus('Connection error');
      };

      socket.onclose = () => {
        if (!active) return;
        if (!opened) urlIndex = (urlIndex + 1) % WS_URLS.length;
        setStatus('Reconnecting...');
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

  const latestTick = ticks.length ? ticks[ticks.length - 1] : null;
  const prevTick = ticks.length > 1 ? ticks[ticks.length - 2] : null;
  const priceDelta = latestTick && prevTick ? latestTick.quote - prevTick.quote : 0;
  const priceDeltaPct = prevTick && prevTick.quote ? (priceDelta / prevTick.quote) * 100 : 0;

  const digitStats = useMemo(() => {
    const counts = Array(10).fill(0) as number[];
    ticks.forEach((t) => {
      counts[t.digit] += 1;
    });
    const total = ticks.length || 1;
    const pcts = counts.map((c) => (ticks.length ? (c / total) * 100 : 0));
    const ranked = [...Array(10).keys()].sort((a, b) => counts[b] - counts[a]);
    const evenCount = ticks.filter((t) => t.digit % 2 === 0).length;
    const oddCount = ticks.length - evenCount;
    const evenPct = ticks.length ? (evenCount / ticks.length) * 100 : 50;
    const oddPct = ticks.length ? (oddCount / ticks.length) * 100 : 50;

    return {
      counts,
      pcts,
      topDigit: ticks.length ? ranked[0] : null,
      lowDigit: ticks.length ? ranked[9] : null,
      evenPct,
      oddPct,
    };
  }, [ticks]);

  const chartGeometry = useMemo(() => {
    const width = 640;
    const height = 260;
    const padLeft = 14;
    const padRight = 68;
    const padTop = 18;
    const padBottom = 26;
    const visible = ticks.slice(-60);

    if (visible.length < 2) {
      return {
        width,
        height,
        linePath: '',
        areaPath: '',
        lastX: width - padRight,
        lastY: height / 2,
        minVal: 0,
        maxVal: 0,
        plotBottom: height - padBottom,
      };
    }

    const values = visible.map((v) => v.quote);
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const span = rawMax - rawMin || 1;
    const minVal = rawMin - span * 0.1;
    const maxVal = rawMax + span * 0.1;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const plotBottom = padTop + plotH;

    const pts = visible.map((pt, i) => {
      const x = padLeft + (i / (visible.length - 1)) * plotW;
      const y = padTop + (1 - (pt.quote - minVal) / (maxVal - minVal)) * plotH;
      return { x, y };
    });

    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const lastPt = pts[pts.length - 1];
    const firstPt = pts[0];
    const areaPath = `${linePath} L ${lastPt.x.toFixed(1)} ${plotBottom.toFixed(1)} L ${firstPt.x.toFixed(1)} ${plotBottom.toFixed(1)} Z`;

    return {
      width,
      height,
      linePath,
      areaPath,
      lastX: lastPt.x,
      lastY: lastPt.y,
      minVal,
      maxVal,
      plotBottom,
    };
  }, [ticks]);

  const payoutMultiplier = useMemo(() => {
    if (tradeMode === 'EVEN_ODD') return 1.818;
    if (tradeMode === 'MATCHES_DIFFERS') return 9.2;
    const spread = Math.max(1, 9 - selectedDigit);
    return Number((1 + spread * 0.24).toFixed(2));
  }, [tradeMode, selectedDigit]);

  const payoutAmount = (stake * payoutMultiplier).toFixed(2);

  const runTrade = async (params: {
    targetSymbol: string;
    targetContract: ContractKind;
    targetDigit: number;
    targetStake: number;
    targetTicks: number;
    origin: string;
  }) => {
    if (busy) return;
    setBusy(true);
    setStatus(`Routing ${params.targetContract} on ${params.targetSymbol} through bot runner...`);
    try {
      const res = await executeTradeViaNormalBot({
        source: params.origin,
        symbol: params.targetSymbol,
        contractType: params.targetContract as 'DIGITOVER' | 'DIGITUNDER' | 'DIGITMATCH' | 'DIGITDIFF',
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
      if (sig.contractType === 'DIGITEVEN' || sig.contractType === 'DIGITODD') {
        setTradeMode('EVEN_ODD');
      } else if (sig.contractType === 'DIGITMATCH' || sig.contractType === 'DIGITDIFF') {
        setTradeMode('MATCHES_DIFFERS');
      } else {
        setTradeMode('OVER_UNDER');
      }
      if (typeof sig.barrier === 'number') setSelectedDigit(sig.barrier);
      const nextStake = sig.stake ?? stake;
      const nextTicks = sig.ticks ?? ticksCount;
      if (sig.stake) setStake(sig.stake);
      if (sig.ticks) setTicksCount(sig.ticks);

      const now = Date.now();
      if (sig.autoExecute && !busy && now - lastAutoTriggerRef.current > 3000) {
        lastAutoTriggerRef.current = now;
        runTrade({
          targetSymbol: sig.symbol,
          targetContract: sig.contractType,
          targetDigit: sig.barrier ?? selectedDigit,
          targetStake: nextStake,
          targetTicks: nextTicks,
          origin: 'ai_scanner_manual_bridge',
        });
      } else {
        setStatus(`AI Scanner armed: ${sig.symbol} ${sig.contractType}`);
      }
    };

    window.addEventListener('masiai:scanner-signal', onScannerSignal);
    return () => window.removeEventListener('masiai:scanner-signal', onScannerSignal);
  }, [scannerSync, busy, stake, ticksCount, selectedDigit]);

  const currentTradeLabel =
    tradeMode === 'EVEN_ODD'
      ? 'Even/Odd'
      : tradeMode === 'MATCHES_DIFFERS'
        ? 'Matches/Differs'
        : 'Over/Under';

  const primaryContract: ContractKind =
    tradeMode === 'EVEN_ODD'
      ? 'DIGITEVEN'
      : tradeMode === 'MATCHES_DIFFERS'
        ? 'DIGITMATCH'
        : 'DIGITOVER';

  const secondaryContract: ContractKind =
    tradeMode === 'EVEN_ODD'
      ? 'DIGITODD'
      : tradeMode === 'MATCHES_DIFFERS'
        ? 'DIGITDIFF'
        : 'DIGITUNDER';

  const primaryTitle =
    tradeMode === 'EVEN_ODD'
      ? 'Even'
      : tradeMode === 'MATCHES_DIFFERS'
        ? `Matches ${selectedDigit}`
        : `Over ${selectedDigit}`;

  const secondaryTitle =
    tradeMode === 'EVEN_ODD'
      ? 'Odd'
      : tradeMode === 'MATCHES_DIFFERS'
        ? `Differs ${selectedDigit}`
        : `Under ${selectedDigit}`;

  const primaryPctText =
    tradeMode === 'EVEN_ODD' ? `${digitStats.evenPct.toFixed(2)}%` : `${payoutMultiplier.toFixed(2)}x`;
  const secondaryPctText =
    tradeMode === 'EVEN_ODD' ? `${digitStats.oddPct.toFixed(2)}%` : `${payoutMultiplier.toFixed(2)}x`;

  const filteredOptions = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return TRADE_OPTIONS.filter((item) => {
      const tabMatch = pickerTab === 'All' || item.category === pickerTab;
      const searchMatch =
        !q || item.label.toLowerCase().includes(q) || item.section.toLowerCase().includes(q);
      return tabMatch && searchMatch;
    });
  }, [pickerTab, pickerSearch]);

  const groupedSections = useMemo(() => {
    const order: TradeOptionItem['section'][] = [
      'Digits',
      'Touch & No Touch',
      'Accumulators',
      'Vanillas',
      'Turbos',
    ];
    return order
      .map((sec) => ({
        section: sec,
        items: filteredOptions.filter((i) => i.section === sec),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredOptions]);

  const cycleTradeMode = (dir: -1 | 1) => {
    const modes: TradeMode[] = ['OVER_UNDER', 'EVEN_ODD', 'MATCHES_DIFFERS'];
    const idx = modes.indexOf(tradeMode);
    setTradeMode(modes[(idx + dir + modes.length) % modes.length]);
  };

  const renderDigitStripItem = (d: number) => {
    const pct = digitStats.pcts[d];
    const isLatest = latestTick?.digit === d;
    const isTop = d === digitStats.topDigit;
    const isLow = d === digitStats.lowDigit;

    let ringColor = '#94a3b8';
    let bgColor = '#ffffff';
    let textColor = '#1e293b';

    if (isLatest) {
      ringColor = '#1e3a8a';
      bgColor = '#1e3a8a';
      textColor = '#ffffff';
    } else if (isTop) {
      ringColor = '#10b981';
    } else if (isLow) {
      ringColor = '#ef4444';
    }

    return (
      <button
        key={d}
        type="button"
        onClick={() => setSelectedDigit(d)}
        style={{
          position: 'relative',
          background: 'transparent',
          border: 'none',
          padding: '4px 0 0',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 3,
        }}
      >
        {isLatest && (
          <span
            style={{
              position: 'absolute',
              top: -7,
              fontSize: 8,
              color: '#1e3a8a',
              lineHeight: 1,
            }}
          >
            ▼
          </span>
        )}
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: '50%',
            border: `2px solid ${ringColor}`,
            background: bgColor,
            color: textColor,
            fontSize: 12,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {d}
        </span>
        <span
          style={{
            fontSize: 10,
            fontWeight: 600,
            color: isLow ? '#ef4444' : isTop ? '#059669' : '#64748b',
          }}
        >
          {pct.toFixed(1)}%
        </span>
      </button>
    );
  };

  return (
    <div
      style={{
        maxWidth: 1160,
        margin: '10px auto 24px',
        padding: '0 12px',
        display: 'grid',
        gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1.85fr) minmax(300px, 1fr)',
        gap: 14,
        color: '#111827',
      }}
    >
      {/* Left panel: Market header, live price chart, and 0-9 digit strip */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e5e7eb',
          borderRadius: 10,
          padding: 14,
          boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 8,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  fontSize: 16,
                  fontWeight: 800,
                  color: '#111827',
                  cursor: 'pointer',
                  padding: '2px 4px 2px 0',
                }}
              >
                {SYMBOLS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: status === 'Live' ? '#059669' : '#d97706',
                }}
              >
                ● {status}
              </span>
            </div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: priceDelta >= 0 ? '#059669' : '#dc2626',
                marginTop: 2,
              }}
            >
              {latestTick ? toPipFormatted(latestTick.quote, pipSize) : '---'}{' '}
              {latestTick && prevTick
                ? `${priceDelta >= 0 ? '+' : ''}${toPipFormatted(priceDelta, pipSize)} (${priceDeltaPct >= 0 ? '+' : ''}${priceDeltaPct.toFixed(2)}%)`
                : ''}
            </div>
          </div>

          <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>{ticks.length} ticks</div>
        </div>

        {/* Live SVG Chart */}
        <div
          style={{
            border: '1px solid #f1f5f9',
            borderRadius: 8,
            background: '#ffffff',
            padding: '4px 6px',
          }}
        >
          <svg
            viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
            style={{ width: '100%', height: isMobile ? 200 : 250, display: 'block' }}
          >
            <defs>
              <linearGradient id="mtChartFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {[0.25, 0.5, 0.75].map((r, i) => {
              const y = 18 + r * 216;
              return (
                <line
                  key={i}
                  x1={14}
                  x2={chartGeometry.width - 68}
                  y1={y}
                  y2={y}
                  stroke="#eef2f6"
                  strokeWidth="1"
                />
              );
            })}

            {chartGeometry.areaPath && <path d={chartGeometry.areaPath} fill="url(#mtChartFill)" />}
            {chartGeometry.linePath && (
              <path
                d={chartGeometry.linePath}
                fill="none"
                stroke="#1e293b"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            )}

            {ticks.length >= 2 && (
              <>
                <line
                  x1={14}
                  x2={chartGeometry.width - 10}
                  y1={chartGeometry.lastY}
                  y2={chartGeometry.lastY}
                  stroke="#111827"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle cx={chartGeometry.lastX} cy={chartGeometry.lastY} r="4" fill="#1e293b" />
                <rect
                  x={chartGeometry.width - 66}
                  y={Math.max(4, Math.min(chartGeometry.height - 26, chartGeometry.lastY - 10))}
                  width={62}
                  height={20}
                  rx={3}
                  fill="#111827"
                />
                <text
                  x={chartGeometry.width - 35}
                  y={Math.max(18, Math.min(chartGeometry.height - 12, chartGeometry.lastY + 3))}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="10"
                  fontWeight="700"
                >
                  {latestTick ? toPipFormatted(latestTick.quote, pipSize) : ''}
                </text>
              </>
            )}
          </svg>
        </div>

        {/* Bottom 0-9 Digit Distribution Strip (0-4 and 5-9 on phone) */}
        <div style={{ marginTop: 10 }}>
          {isMobile ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6 }}>
                {[0, 1, 2, 3, 4].map(renderDigitStripItem)}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6 }}>
                {[5, 6, 7, 8, 9].map(renderDigitStripItem)}
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, minmax(0, 1fr))', gap: 4 }}>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(renderDigitStripItem)}
            </div>
          )}
        </div>
      </div>

      {/* Right panel: Trade ticket with Trade types popover */}
      <div
        ref={pickerRef}
        style={{
          position: 'relative',
          background: '#ffffff',
          border: '1px solid #e5e7eb',
          borderRadius: 10,
          padding: 14,
          boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>Learn about this trade type</span>
          <label
            style={{
              fontSize: 11,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              cursor: 'pointer',
              color: '#4b5563',
            }}
          >
            <input
              type="checkbox"
              checked={scannerSync}
              onChange={(e) => setScannerSync(e.target.checked)}
            />
            AI Scanner Sync
          </label>
        </div>

        {/* Trade Type Trigger Box */}
        <div
          onClick={() => setPickerOpen((o) => !o)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') setPickerOpen((o) => !o);
          }}
          style={{
            border: '1px solid #d1d5db',
            borderRadius: 8,
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#ffffff',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              cycleTradeMode(-1);
            }}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#6b7280',
              fontWeight: 700,
              fontSize: 16,
              cursor: 'pointer',
              padding: '0 4px',
            }}
          >
            ‹
          </button>
          <span style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>{currentTradeLabel}</span>
          <span style={{ color: '#6b7280', fontSize: 12 }}>▾</span>
        </div>

        {/* Trade Types Popover Drawer */}
        {pickerOpen && (
          <div
            style={{
              position: 'absolute',
              top: 86,
              right: isMobile ? 0 : 'calc(100% + 10px)',
              width: isMobile ? '100%' : 460,
              maxHeight: 440,
              overflowY: 'auto',
              background: '#ffffff',
              border: '1px solid #e5e7eb',
              borderRadius: 10,
              boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
              zIndex: 40,
              padding: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 10,
                borderBottom: '1px solid #f1f5f9',
                paddingBottom: 8,
              }}
            >
              <strong style={{ fontSize: 14, color: '#111827' }}>Trade types</strong>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                style={{
                  border: 'none',
                  background: '#f3f4f6',
                  borderRadius: 6,
                  padding: '2px 8px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : '135px 1fr',
                gap: 12,
              }}
            >
              {/* Left Category Filter List */}
              <div style={{ display: 'flex', flexDirection: isMobile ? 'row' : 'column', gap: 4, flexWrap: 'wrap' }}>
                {(['All', 'Multipliers', 'Options', 'Accumulators'] as CategoryTab[]).map((tab) => {
                  const active = pickerTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setPickerTab(tab)}
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: 'none',
                        background: active ? '#fef2f2' : 'transparent',
                        color: active ? '#dc2626' : '#374151',
                        fontWeight: active ? 700 : 500,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>

              {/* Right Search + Sections */}
              <div>
                <input
                  type="text"
                  placeholder="Search"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    borderRadius: 6,
                    border: '1px solid #d1d5db',
                    fontSize: 13,
                    marginBottom: 10,
                    boxSizing: 'border-box',
                  }}
                />

                {groupedSections.map((group) => (
                  <div key={group.section} style={{ marginBottom: 12 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#374151',
                        marginBottom: 6,
                        borderBottom: '1px solid #f1f5f9',
                        paddingBottom: 4,
                      }}
                    >
                      {group.section}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {group.items.map((opt) => {
                        const isSelected = opt.mode && opt.mode === tradeMode;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              if (opt.mode) {
                                setTradeMode(opt.mode);
                                setStatus(`Selected ${opt.label}`);
                              } else {
                                setStatus(`${opt.label} selected — using digit execution bridge.`);
                              }
                              setPickerOpen(false);
                            }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '7px 8px',
                              borderRadius: 6,
                              border: 'none',
                              background: isSelected ? '#f1f5f9' : 'transparent',
                              color: isSelected ? '#111827' : '#374151',
                              fontWeight: isSelected ? 700 : 500,
                              fontSize: 13,
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            <span>{opt.label}</span>
                            {opt.badge && (
                              <span
                                style={{
                                  background: '#dc2626',
                                  color: '#ffffff',
                                  fontSize: 9,
                                  fontWeight: 800,
                                  padding: '2px 5px',
                                  borderRadius: 4,
                                }}
                              >
                                {opt.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Ticks Duration Box */}
        <div
          style={{
            border: '1px solid #e5e7eb',
            borderRadius: 8,
            padding: '10px 12px',
            background: '#fafafa',
          }}
        >
          <div style={{ textAlign: 'center', fontSize: 12, color: '#6b7280', marginBottom: 6 }}>Ticks</div>
          <input
            type="range"
            min={1}
            max={10}
            value={ticksCount}
            onChange={(e) => setTicksCount(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#111827', cursor: 'pointer' }}
          />
          <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 700, marginTop: 4 }}>
            {ticksCount} {ticksCount === 1 ? 'Tick' : 'Ticks'}
          </div>
        </div>

        {/* Last Digit Prediction Keypad (0-4 top row, 5-9 bottom row) */}
        <div>
          <div style={{ textAlign: 'center', fontSize: 12, color: '#4b5563', fontWeight: 600, marginBottom: 6 }}>
            Last Digit Prediction
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
              const active = selectedDigit === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDigit(d)}
                  style={{
                    padding: '6px 0',
                    borderRadius: 6,
                    border: active ? '1.5px solid #1e293b' : '1px solid #e5e7eb',
                    background: active ? '#1e293b' : '#f9fafb',
                    color: active ? '#ffffff' : '#111827',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>

        {/* Stake & Payout Row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div
            style={{
              border: '1px solid #d1d5db',
              borderRadius: 8,
              padding: '8px 8px 10px',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: '#111827', marginBottom: 6 }}>Stake</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
              <button
                type="button"
                onClick={() => setStake((s) => Math.max(1, Number((s - 1).toFixed(2))))}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 4,
                  border: 'none',
                  background: '#f3f4f6',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                −
              </button>
              <input
                type="number"
                min={0.35}
                step={0.5}
                value={stake}
                onChange={(e) => setStake(Math.max(0, Number(e.target.value) || 0))}
                style={{
                  width: '100%',
                  border: 'none',
                  textAlign: 'center',
                  fontSize: 14,
                  fontWeight: 700,
                  background: 'transparent',
                }}
              />
              <button
                type="button"
                onClick={() => setStake((s) => Number((s + 1).toFixed(2)))}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 4,
                  border: 'none',
                  background: '#f3f4f6',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                +
              </button>
            </div>
          </div>

          <div
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: 8,
              padding: '8px 8px 10px',
              textAlign: 'center',
              background: '#f9fafb',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: '#6b7280', marginBottom: 6 }}>Payout</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#374151', paddingTop: 2 }}>{payoutAmount}</div>
          </div>
        </div>

        {/* Currency & Payout Line */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ color: '#9ca3af', fontWeight: 700 }}>‹</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              style={{
                border: 'none',
                background: 'transparent',
                fontWeight: 700,
                fontSize: 12,
                color: '#111827',
                cursor: 'pointer',
              }}
            >
              <option value="USD">USD</option>
              <option value="KES">KES</option>
            </select>
          </div>
          <span style={{ color: '#4b5563', fontWeight: 600 }}>
            Payout <strong>{payoutAmount} {currency}</strong>
          </span>
        </div>

        {/* Primary & Secondary Trade Buttons */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runTrade({
                targetSymbol: symbol,
                targetContract: primaryContract,
                targetDigit: selectedDigit,
                targetStake: stake,
                targetTicks: ticksCount,
                origin: 'manual_trader',
              })
            }
            style={{
              background: '#00a896',
              color: '#ffffff',
              border: 'none',
              borderRadius: 8,
              padding: '10px 8px',
              cursor: busy ? 'not-allowed' : 'pointer',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            <span>{primaryTitle}</span>
            <span style={{ fontSize: 11, opacity: 0.95 }}>{primaryPctText}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runTrade({
                targetSymbol: symbol,
                targetContract: secondaryContract,
                targetDigit: selectedDigit,
                targetStake: stake,
                targetTicks: ticksCount,
                origin: 'manual_trader',
              })
            }
            style={{
              background: '#ef4444',
              color: '#ffffff',
              border: 'none',
              borderRadius: 8,
              padding: '10px 8px',
              cursor: busy ? 'not-allowed' : 'pointer',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            <span>{secondaryTitle}</span>
            <span style={{ fontSize: 11, opacity: 0.95 }}>{secondaryPctText}</span>
          </button>
        </div>

        <div style={{ fontSize: 11, color: '#6b7280', lineHeight: 1.4 }}>{status}</div>
      </div>
    </div>
  );
};

export default ManualTrader;

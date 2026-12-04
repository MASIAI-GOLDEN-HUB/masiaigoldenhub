import React, { useState } from 'react';

interface DashboardProps {
  onNavigateTab: (tab: string) => void;
  onSearchBot?: (query: string, category: string) => void;
  isFastExecution?: boolean;
  onToggleFastExecution?: () => void;
  onRunBot?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  onNavigateTab,
  onSearchBot,
  isFastExecution = true,
  onToggleFastExecution,
  onRunBot,
}) => {
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchBot?.(query, category);
    onNavigateTab('trading_bots');
  };

  return (
    <div style={{ padding: 16, maxWidth: '100%' }}>
      <div className="masiai-execution-strip">
        <button
          type="button"
          onClick={onRunBot}
          style={{
            background: '#10b981',
            color: '#ffffff',
            border: 'none',
            borderRadius: 6,
            padding: '8px 16px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          ▶ Run
        </button>
        <button
          type="button"
          onClick={onToggleFastExecution}
          style={{
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            borderRadius: 999,
            padding: '6px 12px',
            fontWeight: 700,
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          Execution <strong>{isFastExecution ? 'FAST' : 'NORMAL'}</strong>
        </button>
      </div>

      <form
        onSubmit={handleSearchSubmit}
        style={{
          display: 'flex',
          maxWidth: 640,
          margin: '16px auto',
          border: '1px solid #cbd5e1',
          borderRadius: 8,
          overflow: 'hidden',
          background: '#ffffff',
        }}
      >
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          style={{ padding: '10px 12px', border: 'none', borderRight: '1px solid #cbd5e1', background: '#f8fafc' }}
        >
          <option value="All">All</option>
          <option value="Free Bots">Free Bots</option>
          <option value="Premium Bots">Premium Bots</option>
          <option value="Strategies">Strategies</option>
        </select>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for a bot..."
          style={{ flex: 1, padding: '10px 12px', border: 'none', minWidth: 0 }}
        />
        <button
          type="submit"
          style={{ background: '#07132a', color: '#ffffff', border: 'none', padding: '0 18px', cursor: 'pointer' }}
        >
          🔍
        </button>
      </form>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 12,
          maxWidth: 920,
          margin: '0 auto 20px',
        }}
      >
        {[
          { label: 'Load Bot', icon: '🖥️', target: 'bot_builder' },
          { label: 'Premium Bots', icon: '🧩', target: 'trading_bots' },
          { label: 'Free Bots', icon: '🤖', target: 'trading_bots' },
          { label: 'Analysis Tool', icon: '📊', target: 'analysis_tool' },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigateTab(card.target)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '14px 16px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <span style={{ fontSize: 20 }}>{card.icon}</span>
            <span>{card.label}</span>
          </button>
        ))}
      </div>

      <div
        style={{
          maxWidth: 920,
          margin: '0 auto',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 12,
          padding: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
          <span>Live Trading Signals</span>
        </div>
        <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Connecting to markets...</div>
        <div
          style={{
            marginTop: 14,
            background: '#f8fafc',
            borderRadius: 10,
            padding: 28,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 24, marginBottom: 6 }}>📡</div>
          <div style={{ fontWeight: 700 }}>Scanning markets...</div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
            Loading live ticks from Deriv. This usually takes a few seconds.
          </div>
        </div>
      </div>
    </div>
  );
};

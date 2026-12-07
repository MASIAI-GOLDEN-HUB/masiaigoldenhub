import React, { useState } from 'react';

interface DashboardProps {
  onNavigateTab: (tab: string) => void;
  onSearchBot?: (query: string, category: string) => void;
  isFastExecution?: boolean;
  onToggleFastExecution?: () => void;
  onRunBot?: () => void;
}

const NAV_TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: '⌂' },
  { id: 'bot_builder', label: 'Bot Builder', icon: '⚙' },
  { id: 'trading_bots', label: 'Trading Bots', icon: '🤖' },
  { id: 'bulk_trader', label: 'Bulk Trader', icon: '📈' },
  { id: 'pro_ai', label: 'Pro AI', icon: '🧠' },
  { id: 'dual_edge', label: 'Dual Edge', icon: '⇄' },
  { id: 'analysis_tool', label: 'Analysis Tool', icon: '🔍' },
  { id: 'copy_trading', label: 'Copy Trading', icon: '💼' },
  { id: 'charts', label: 'Charts', icon: '📊' },
];

export const Dashboard: React.FC<DashboardProps> = ({
  onNavigateTab,
  onSearchBot,
  isFastExecution = true,
  onToggleFastExecution,
  onRunBot,
}) => {
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [activeNav, setActiveNav] = useState('dashboard');
  const [showBanner, setShowBanner] = useState(true);
  const [showDisclaimer, setShowDisclaimer] = useState(false);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchBot?.(query, category);
    onNavigateTab('trading_bots');
  };

  const handleNavClick = (tabId: string) => {
    setActiveNav(tabId);
    onNavigateTab(tabId);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f8fafc',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        position: 'relative',
        paddingBottom: 64,
      }}
    >
      {/* Top Crimson Announcement Strip */}
      {showBanner && (
        <div
          style={{
            background: '#dc2626',
            color: '#ffffff',
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.04em',
            padding: '6px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>
            WWW.MASIAIGOLDENHUB.SITE — YOUR HUB FOR TRADING KNOWLEDGE, DERIV INDICES, AND MORE
          </span>
          <button
            type="button"
            onClick={() => setShowBanner(false)}
            aria-label="Close announcement"
            style={{
              background: 'rgba(255,255,255,0.2)',
              border: 'none',
              color: '#ffffff',
              borderRadius: '50%',
              width: 18,
              height: 18,
              fontSize: 12,
              lineHeight: '18px',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Deep Navy Navigation Strip */}
      <nav
        style={{
          background: '#06152d',
          display: 'flex',
          alignItems: 'center',
          overflowX: 'auto',
          borderBottom: '1px solid #0f294a',
        }}
      >
        {NAV_TABS.map((tab) => {
          const isActive = activeNav === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNavClick(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '12px 16px',
                background: isActive ? '#0a3d7a' : 'transparent',
                color: '#ffffff',
                border: 'none',
                borderBottom: isActive ? '2px solid #38bdf8' : '2px solid transparent',
                fontWeight: 700,
                fontSize: 13,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              <span style={{ color: '#38bdf8', fontSize: 14 }}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content Container */}
      <div style={{ maxWidth: 1120, margin: '0 auto', padding: '20px 16px' }}>
        {/* Search Bar + Run & Execution FAST Controls Row */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            marginBottom: 22,
          }}
        >
          <form
            onSubmit={handleSearchSubmit}
            style={{
              display: 'flex',
              flex: '1 1 420px',
              maxWidth: 560,
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              overflow: 'hidden',
              background: '#ffffff',
              boxShadow: '0 1px 2px rgba(15, 23, 42, 0.05)',
            }}
          >
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              style={{
                padding: '10px 12px',
                border: 'none',
                borderRight: '1px solid #e2e8f0',
                background: '#f8fafc',
                fontWeight: 600,
                fontSize: 13,
                color: '#1e293b',
                cursor: 'pointer',
              }}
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
              style={{
                flex: 1,
                padding: '10px 14px',
                border: 'none',
                outline: 'none',
                fontSize: 13,
                minWidth: 0,
              }}
            />
            <button
              type="submit"
              aria-label="Search bots"
              style={{
                background: '#062c56',
                color: '#ffffff',
                border: 'none',
                padding: '0 18px',
                cursor: 'pointer',
                fontSize: 14,
              }}
            >
              🔍
            </button>
          </form>

          {/* Run + Execution FAST Toggle Pill */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={onRunBot}
              style={{
                background: '#14b8a6',
                color: '#ffffff',
                border: 'none',
                borderRadius: 6,
                padding: '10px 18px',
                fontWeight: 800,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 2px 6px rgba(20, 184, 166, 0.3)',
              }}
            >
              <span>▶</span>
              <span>Run</span>
            </button>

            <button
              type="button"
              onClick={onToggleFastExecution}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                background: '#f0fdfa',
                border: '1px solid #99f6e4',
                borderRadius: 6,
                padding: '6px 12px',
                cursor: 'pointer',
              }}
            >
              <div style={{ textAlign: 'left', lineHeight: 1.15 }}>
                <div style={{ fontSize: 10, color: '#64748b', fontWeight: 600 }}>Execution</div>
                <div style={{ fontSize: 12, color: '#0f172a', fontWeight: 800 }}>
                  {isFastExecution ? 'FAST' : 'NORMAL'}
                </div>
              </div>
              {/* Visual Toggle Switch */}
              <span
                style={{
                  width: 34,
                  height: 18,
                  borderRadius: 999,
                  background: isFastExecution ? '#14b8a6' : '#cbd5e1',
                  position: 'relative',
                  display: 'inline-block',
                  transition: 'background 0.2s',
                }}
              >
                <span
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: '50%',
                    background: '#ffffff',
                    position: 'absolute',
                    top: 2,
                    left: isFastExecution ? 18 : 2,
                    transition: 'left 0.2s',
                  }}
                />
              </span>
            </button>
          </div>
        </div>

        {/* 4 Quick-Action Cards with Colored Left Borders */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: 14,
            maxWidth: 840,
            margin: '0 auto 24px',
          }}
        >
          {[
            {
              label: 'Load Bot',
              icon: '🖥️',
              target: 'bot_builder',
              accent: '#1d4ed8',
              iconBg: '#eff6ff',
            },
            {
              label: 'Premium Bots',
              icon: '🧩',
              target: 'trading_bots',
              accent: '#f59e0b',
              iconBg: '#fffbeb',
            },
            {
              label: 'Free Bots',
              icon: '🤖',
              target: 'trading_bots',
              accent: '#10b981',
              iconBg: '#ecfdf5',
            },
            {
              label: 'Analysis Tool',
              icon: '📊',
              target: 'analysis_tool',
              accent: '#7c3aed',
              iconBg: '#f5f3ff',
            },
          ].map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => handleNavClick(card.target)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px 16px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderLeft: `4px solid ${card.accent}`,
                borderRadius: 8,
                fontWeight: 700,
                fontSize: 13,
                color: '#0f172a',
                cursor: 'pointer',
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
              }}
            >
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 6,
                  background: card.iconBg,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 18,
                }}
              >
                {card.icon}
              </span>
              <span>{card.label}</span>
            </button>
          ))}
        </div>

        {/* Live Trading Signals Scanner Panel */}
        <div
          style={{
            maxWidth: 720,
            margin: '0 auto',
            background: 'linear-gradient(135deg, #f8fafc 0%, #e0f2fe 100%)',
            border: '1px solid #bae6fd',
            borderRadius: 12,
            padding: 20,
            boxShadow: '0 4px 14px rgba(14, 116, 144, 0.06)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 18, color: '#0f172a' }}>
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: '50%',
                background: '#14b8a6',
                display: 'inline-block',
                boxShadow: '0 0 0 3px rgba(20, 184, 166, 0.2)',
              }}
            />
            <span>Live Trading Signals</span>
          </div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Connecting to markets...</div>

          <div
            style={{
              marginTop: 14,
              background: '#ffffff',
              border: '1px dashed #cbd5e1',
              borderRadius: 10,
              padding: '32px 20px',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 28, marginBottom: 8 }}>📡</div>
            <div style={{ fontWeight: 800, fontSize: 14, color: '#0f172a' }}>Scanning markets...</div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
              Loading live tick data from Deriv. This usually takes a few seconds.
            </div>
          </div>
        </div>
      </div>

      {/* Floating Left Circular Pro AI Button */}
      <button
        type="button"
        onClick={() => handleNavClick('pro_ai')}
        title="Open Pro AI"
        style={{
          position: 'fixed',
          left: 24,
          bottom: 72,
          width: 56,
          height: 56,
          borderRadius: '50%',
          background: 'radial-gradient(circle, #6366f1 0%, #312e81 100%)',
          color: '#ffffff',
          border: '4px solid rgba(99, 102, 241, 0.25)',
          boxShadow: '0 6px 18px rgba(79, 70, 229, 0.35)',
          fontWeight: 900,
          fontSize: 15,
          cursor: 'pointer',
          zIndex: 40,
        }}
      >
        AI
      </button>

      {/* Bottom-Left Yellow Risk Disclaimer Pill */}
      <button
        type="button"
        onClick={() => setShowDisclaimer(!showDisclaimer)}
        style={{
          position: 'fixed',
          left: 16,
          bottom: 14,
          background: '#facc15',
          color: '#0f172a',
          border: 'none',
          borderRadius: 6,
          padding: '6px 14px',
          fontWeight: 800,
          fontSize: 12,
          cursor: 'pointer',
          boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
          zIndex: 40,
        }}
      >
        Risk Disclaimer
      </button>

      {showDisclaimer && (
        <div
          style={{
            position: 'fixed',
            left: 16,
            bottom: 48,
            maxWidth: 340,
            background: '#0f172a',
            color: '#f8fafc',
            padding: 12,
            borderRadius: 8,
            fontSize: 11,
            lineHeight: 1.4,
            boxShadow: '0 8px 20px rgba(0,0,0,0.25)',
            zIndex: 50,
          }}
        >
          Trading Deriv synthetic indices and options carries high risk. Past bot performance does not guarantee future results. Trade responsibly.
        </div>
      )}
    </div>
  );
};

export default Dashboard;

import React, { useEffect, useState } from 'react';

export interface MasiaiTabItem {
  id: string;
  label: string;
  icon?: string;
}

export const MASIAI_TABS: MasiaiTabItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '🏠' },
  { id: 'bot_builder', label: 'Bot Builder', icon: '⚙️' },
  { id: 'trading_bots', label: 'Trading Bots', icon: '🤖' },
  { id: 'bulk_trader', label: 'Bulk Trader', icon: '📦' },
  { id: 'pro_ai', label: 'Pro AI', icon: '🧠' },
  { id: 'dual_edge', label: 'Dual Edge', icon: '🔄' },
  { id: 'analysis_tool', label: 'Analysis Tool', icon: '🔍' },
  { id: 'copy_trading', label: 'Copy Trading', icon: '📋' },
  { id: 'charts', label: 'Charts', icon: '📈' },
  { id: 'tutorials', label: 'Tutorials', icon: '🎬' },
  { id: 'risk_calculator', label: 'Risk Calculator', icon: '🧮' },
  { id: 'manual_trader', label: 'Manual Trader', icon: '🎯' },
  { id: 'tradingview', label: 'TradingView', icon: '📊' },
];

interface MasiaiHeaderProps {
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  accountLabel?: string;
  balanceLabel?: string;
  onRunBot?: () => void;
}

export const MasiaiHeader: React.FC<MasiaiHeaderProps> = ({
  activeTab,
  onSelectTab,
  accountLabel = 'Demo account',
  balanceLabel = '7,957.69 USD',
  onRunBot,
}) => {
  const [botStatus, setBotStatus] = useState<string>('Bot is not running');
  const [isRunning, setIsRunning] = useState<boolean>(false);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ state?: string; message?: string; result?: { message?: string } }>;
      const detail = custom.detail;
      if (!detail) return;
      if (detail.state === 'running') {
        setIsRunning(true);
        setBotStatus('Bot executing trade...');
      } else if (detail.state === 'executed') {
        setIsRunning(false);
        setBotStatus(detail.result?.message || 'Trade executed on bot');
      } else if (detail.state === 'error') {
        setIsRunning(false);
        setBotStatus(detail.message || detail.result?.message || 'Bot execution error');
      }
    };
    window.addEventListener('masiai:bot-execution', handler);
    return () => window.removeEventListener('masiai:bot-execution', handler);
  }, []);

  return (
    <header style={{ width: '100%', maxWidth: '100%' }}>
      <div className="masiai-top-header">
        <div className="masiai-brand-bar">
          <img src="/masiai-logo.jpg" alt="MASIAI GOLDEN HUB" className="masiai-brand-logo" />
          <div>
            <div className="masiai-brand-title">MASIAI GOLDEN HUB</div>
            <div style={{ fontSize: 10, color: '#b45309', fontWeight: 700 }}>TRADING • CRYPTO • DIGITAL WORK</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, color: '#d97706', fontWeight: 700 }}>{accountLabel}</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a' }}>{balanceLabel}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsRunning((v) => !v);
              onRunBot?.();
            }}
            style={{
              background: isRunning ? '#ef4444' : '#0284c7',
              color: '#ffffff',
              border: 'none',
              borderRadius: 8,
              padding: '8px 14px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {isRunning ? '■ Stop' : '▶ Run'}
          </button>
        </div>
      </div>

      <nav className="masiai-nav-tabs" aria-label="Primary Navigation">
        {MASIAI_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`masiai-tab-btn ${activeTab === tab.id ? 'is-active' : ''}`}
            onClick={() => onSelectTab(tab.id)}
          >
            {tab.icon && <span>{tab.icon}</span>}
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      <div className="masiai-execution-strip">
        <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>{botStatus}</span>
      </div>
    </header>
  );
};

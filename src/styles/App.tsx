import React, { useState } from 'react';
import './styles/masiai-update9.css';
import { MasiaiHeader } from './components/header/MasiaiHeader';
import { Dashboard } from './components/dashboard';
import { TradingBotsGrid } from './components/trading-bots/TradingBotsGrid';
import { ProAI } from './components/pro-ai';
import { AIScanner } from './components/ai-scanner';
import { ManualTrader } from './components/manual-trader';
import { DigitDistribution } from './components/analysis-tool/DigitDistribution';
import { TradingViewChart } from './components/trading-view-chart/trading-view';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [loadedBotName, setLoadedBotName] = useState<string>('Masiai Flexi Over/Under Bot');
  const [loadedBotXml, setLoadedBotXml] = useState<string>('');
  const [isFastExecution, setIsFastExecution] = useState<boolean>(true);

  return (
    <div style={{ minHeight: '100vh', background: '#f1f5f9', maxWidth: '100%', overflowX: 'hidden' }}>
      <MasiaiHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onRunBot={() => {
          window.dispatchEvent(
            new CustomEvent('masiai:bot-execution', {
              detail: { state: 'running' },
            })
          );
        }}
      />

      <main style={{ maxWidth: '100%', paddingBottom: 80 }}>
        {activeTab === 'dashboard' && (
          <Dashboard
            onNavigateTab={setActiveTab}
            isFastExecution={isFastExecution}
            onToggleFastExecution={() => setIsFastExecution((v) => !v)}
            onRunBot={() => {
              window.dispatchEvent(
                new CustomEvent('masiai:bot-execution', {
                  detail: { state: 'running' },
                })
              );
            }}
          />
        )}

        {activeTab === 'trading_bots' && (
          <TradingBotsGrid
            onLoadBotXml={(xmlText, bot) => {
              setLoadedBotName(bot.name);
              setLoadedBotXml(xmlText);
              setActiveTab('bot_builder');
            }}
          />
        )}

        {activeTab === 'bot_builder' && (
          <div style={{ padding: 16 }}>
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
              <h3 style={{ marginTop: 0 }}>Bot Builder — {loadedBotName}</h3>
              <p style={{ fontSize: 13, color: '#475569' }}>
                Strategy XML loaded and ready for Deriv DBot execution.
              </p>
              {loadedBotXml && (
                <pre
                  style={{
                    maxHeight: 260,
                    overflow: 'auto',
                    background: '#0f172a',
                    color: '#e2e8f0',
                    padding: 12,
                    borderRadius: 8,
                    fontSize: 11,
                  }}
                >
                  {loadedBotXml}
                </pre>
              )}
            </div>
          </div>
        )}

        {activeTab === 'pro_ai' && <ProAI />}

        {activeTab === 'manual_trader' && <ManualTrader />}

        {activeTab === 'analysis_tool' && (
          <div style={{ padding: 16 }}>
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong>Digit Distribution (1000 ticks)</strong>
                <span style={{ fontSize: 12, color: '#64748b' }}>MASIAI GOLDEN HUB</span>
              </div>
              <DigitDistribution
                counts={[88, 82, 105, 92, 93, 92, 109, 115, 115, 86]}
                lastDigit={3}
              />
            </div>
          </div>
        )}

        {(activeTab === 'tradingview' || activeTab === 'charts') && <TradingViewChart />}
      </main>

      <AIScanner />
    </div>
  );
};

export default App;

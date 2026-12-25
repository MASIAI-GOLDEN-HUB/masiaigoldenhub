import React, { useState } from 'react';
import { MASIAI_BOTS_CATALOG, type MasiaiBotItem } from './botsCatalog';

interface TradingBotsGridProps {
  onLoadBotXml: (xmlText: string, bot: MasiaiBotItem) => void;
}

export const TradingBotsGrid: React.FC<TradingBotsGridProps> = ({ onLoadBotXml }) => {
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [search, setSearch] = useState<string>('');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string>('');

  const categories = ['All', 'Free Bots', 'Scalper Bots', 'SpeedBots', 'Strategies'];

  const visibleBots = MASIAI_BOTS_CATALOG.filter((bot) => {
    const matchesCat = activeCategory === 'All' || bot.category === activeCategory;
    const matchesQuery =
      !search.trim() ||
      bot.name.toLowerCase().includes(search.toLowerCase()) ||
      bot.description.toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesQuery;
  });

  const handleLoad = async (bot: MasiaiBotItem) => {
    setLoadingId(bot.id);
    setFeedback('');
    try {
      const resp = await fetch(bot.xmlPath);
      if (!resp.ok) throw new Error(`Missing XML file at ${bot.xmlPath}`);
      const xmlText = await resp.text();
      onLoadBotXml(xmlText, bot);
      setFeedback(`Loaded ${bot.name} into Bot Builder. Click Run to execute.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load bot XML.');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div style={{ padding: 16, maxWidth: '100%' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: activeCategory === cat ? '#e0f2fe' : '#ffffff',
              color: activeCategory === cat ? '#0369a1' : '#334155',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {cat}
          </button>
        ))}
      </div>

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search bots..."
        style={{
          width: '100%',
          maxWidth: 420,
          padding: '10px 12px',
          borderRadius: 8,
          border: '1px solid #cbd5e1',
          marginBottom: 16,
        }}
      />

      {feedback && (
        <div style={{ marginBottom: 12, padding: '8px 12px', background: '#ecfdf5', color: '#065f46', borderRadius: 8, fontSize: 13 }}>
          {feedback}
        </div>
      )}

      <div className="masiai-bots-grid">
        {visibleBots.map((bot) => (
          <div
            key={bot.id}
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 14,
            }}
          >
            <div>
              <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>{bot.name}</h3>
              <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.5 }}>{bot.description}</p>
            </div>
            <button
              type="button"
              disabled={loadingId === bot.id}
              onClick={() => handleLoad(bot)}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: 8,
                border: 'none',
                background: '#0284c7',
                color: '#ffffff',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {loadingId === bot.id ? 'LOADING...' : 'LOAD FREE BOT'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

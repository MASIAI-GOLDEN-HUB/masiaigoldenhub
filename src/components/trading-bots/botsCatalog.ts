export interface MasiaiBotItem {
  id: string;
  name: string;
  category: 'Free Bots' | 'Scalper Bots' | 'SpeedBots' | 'Strategies';
  description: string;
  xmlPath: string;
}

export const MASIAI_BOTS_CATALOG: MasiaiBotItem[] = [
  {
    id: 'masiai-flexi-over-under',
    name: 'Masiai Flexi Over/Under Bot',
    category: 'Free Bots',
    description: 'Flexible Over/Under digit strategy for synthetic indices. Always test on Demo first.',
    xmlPath: '/bots/masiai-flexi-over-under.xml',
  },
  {
    id: 'masiai-apex',
    name: 'MASIAI_APEX',
    category: 'Free Bots',
    description: 'Masiai 2026 Edition trading bot with advanced market analysis and automated execution.',
    xmlPath: '/bots/masiai-apex.xml',
  },
  {
    id: 'alpha-2026-edition',
    name: 'Alpha Version 2026 Edition',
    category: 'Free Bots',
    description: 'Automated trading bot with digit momentum confirmation and Martingale recovery.',
    xmlPath: '/bots/alpha-2026-edition.xml',
  },
  {
    id: 'updated-candle-mine',
    name: 'Updated Version Of Candle Mine',
    category: 'Free Bots',
    description: 'Automated trading system designed for consistent profits with intelligent risk management.',
    xmlPath: '/bots/updated-candle-mine.xml',
  },
  {
    id: 'entry-pro',
    name: 'Entry Pro',
    category: 'Free Bots',
    description: 'Smart entry confirmation bot targeting optimal digit barriers with precision recovery.',
    xmlPath: '/bots/entry-pro.xml',
  },
  {
    id: 'updated-expert-wager-v3',
    name: 'Updated Expert Wager Version 3',
    category: 'Free Bots',
    description: 'Trades rise/fall markets, even/odd, matches/differs, and over/under contracts.',
    xmlPath: '/bots/updated-expert-wager-v3.xml',
  },
];

import { useEffect, useMemo, useState } from 'react';

const WS_URL = 'wss://ws.derivws.com/websockets/v3?app_id=1089';

const NAV_ITEMS = [
    'Dashboard',
    'Bot Builder',
    'Trading Bots',
    'Bulk Trader',
    'Pro AI',
    'Dual Edge',
    'Analysis Tool',
    'Copy Trading',
    'Charts',
    'Risk Calculator',
    'Manual Trader',
    'TradingView',
] as const;

type NavTab = (typeof NAV_ITEMS)[number];

const extractLastDigit = (quote: number | string

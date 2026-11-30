'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';

const MARKETS = [
  { symbol: 'R_10', label: 'Volatility 10 Index', pipSize: 3 },
  { symbol: 'R_25', label: 'Volatility 25 Index', pipSize: 3 },
  { symbol: 'R_50', label: 'Volatility 50 Index', pipSize: 4 },
  { symbol: 'R_75', label: 'Volatility 75 Index', pipSize: 4 },
  { symbol: 'R_100', label: 'Volatility 100 Index', pipSize: 2 },
  { symbol: '1HZ10V', label: 'Volatility 10 (1s) Index', pipSize: 2 },
];

const APP_ID =
  process.env.NEXT_PUBLIC_DERIV_APP_ID || '355hPiJB7yMmMeHiOQNdB';

function extractLastDigit(quote: number, pipSize: number): number {
  const fixed = Number(quote).toFixed(pipSize);
  const lastChar = fixed[fixed.length - 1];
  return parseInt(lastChar, 10);
}

export default function LiveDigitAnalyzer() {
  const [selectedSymbol, setSelectedSymbol] = useState<string>('R_100');
  const [digits, setDigits] = useState<number[]>([]);
  const [status, setStatus] = useState<string>('Connecting...');
  const wsRef = useRef<WebSocket | null>(null);

  const activeMarket = useMemo(
    () => MARKETS.find((m) => m.symbol === selectedSymbol) || MARKETS[4],
    [selectedSymbol]
  );

  useEffect(() => {
    setDigits([]);
    setStatus('Connecting to Deriv...');

    const ws = new WebSocket(
      `wss://

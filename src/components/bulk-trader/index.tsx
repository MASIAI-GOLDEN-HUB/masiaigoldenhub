// Live Deriv WebSocket tick history + real-time tick stream with auto-reconnect
    useEffect(() => {
        let isDisposed = false;
        let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
        let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
        let connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
        const primaryAppId = resolveAppId();
        const count = Math.max(50, Math.min(5000, Number(tickCountHistory) || 1000));

        const connectStream = (activeAppId: string = primaryAppId, triedFallback: boolean = false) => {
            if (isDisposed) return;

            setFeedStatus(`Connecting (app_id ${activeAppId})...`);
            const ws = new WebSocket(`wss://ws.derivws.com/websockets/v3?app_id=${activeAppId}`);
            wsRef.current = ws;

            connectTimeoutTimer = setTimeout(() => {
                if (!isDisposed && ws.readyState === WebSocket.CONNECTING) {
                    ws.close();
                    if (!triedFallback && activeAppId !== '1089') {
                        setFeedStatus(`app_id ${activeAppId} timed out — trying 1089...`);
                        connectStream('1089', true);
                    }
                }
            }, 4000);

            ws.onopen = () => {
                if (connectTimeoutTimer) {
                    clearTimeout(connectTimeoutTimer);
                    connectTimeoutTimer = null;
                }
                if (isDisposed) {
                    ws.close();
                    return;
                }
                setFeedStatus(`Subscribing to ${selectedMarket.label} (app_id ${activeAppId})...`);
                ws.send(
                    JSON.stringify({
                        ticks_history: symbol,
                        adjust_start_time: 1,
                        count,
                        end: 'latest',
                        style: 'ticks',
                        subscribe: 1,
                    })
                );

                heartbeatTimer = setInterval(() => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ ping: 1 }));
                    }
                }, 25000);
            };

            ws.onmessage = event => {
                if (isDisposed) return;
                try {
                    const data = JSON.parse(event.data);
                    if (data.error) {
                        setFeedStatus(`Deriv error: ${data.error.message || data.error.code || 'Stream rejected'}`);
                        return;
                    }
                    if (data.msg_type === 'history' && data.history?.prices && data.history?.times) {
                        const samples: TickSample[] = data.history.prices.map((p: number, idx: number) => ({
                            quote: Number(p),
                            lastDigit: extractLastDigit(Number(p), selectedMarket.decimals),
                            epoch: Number(data.history.times[idx] || Date.now() / 1000),
                        }));
                        setTickHistory(samples.slice(-count));
                        if (samples.length > 0) {
                            setCurrentTick(samples[samples.length - 1].quote);
                        }
                        setFeedStatus(`Live (${Math.min(samples.length, count)} ticks) • ${selectedMarket.label}`);
                    } else if (data.msg_type === 'tick' && data.tick) {
                        const quote = Number(data.tick.quote);
                        if (!Number.isNaN(quote)) {
                            const sample: TickSample = {
                                quote,
                                lastDigit: extractLastDigit(quote, selectedMarket.decimals),
                                epoch: Number(data.tick.epoch || Date.now() / 1000),
                            };
                            setCurrentTick(quote);
                            setTickHistory(prev => [...prev.slice(-(count - 1)), sample]);
                            setFeedStatus(`Live • ${selectedMarket.label}`);
                        }
                    }
                } catch {
                    // Ignore malformed frames
                }
            };

            ws.onerror = () => {
                if (connectTimeoutTimer) {
                    clearTimeout(connectTimeoutTimer);
                    connectTimeoutTimer = null;
                }
                if (!isDisposed) {
                    if (!triedFallback && activeAppId !== '1089') {
                        connectStream('1089', true);
                    } else {
                        setFeedStatus(`Connection error (app_id ${activeAppId}) — retrying...`);
                    }
                }
            };

            ws.onclose = ev => {
                if (connectTimeoutTimer) {
                    clearTimeout(connectTimeoutTimer);
                    connectTimeoutTimer = null;
                }
                if (heartbeatTimer) {
                    clearInterval(heartbeatTimer);
                    heartbeatTimer = null;
                }
                if (!isDisposed) {
                    const reason = ev.reason ? ` (${ev.reason})` : ` [code ${ev.code}]`;
                    setFeedStatus(`Tick stream disconnected${reason} — reconnecting...`);
                    reconnectTimer = setTimeout(() => connectStream(activeAppId, triedFallback), 2000);
                }
            };
        };

        connectStream(primaryAppId, false);

        return () => {
            isDisposed = true;
            if (connectTimeoutTimer) clearTimeout(connectTimeoutTimer);
            if (reconnectTimer) clearTimeout(reconnectTimer);
            if (heartbeatTimer) clearInterval(heartbeatTimer);
            if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
                wsRef.current.close();
            }
        };
    }, [symbol, tickCountHistory, selectedMarket.decimals, selectedMarket.label]);

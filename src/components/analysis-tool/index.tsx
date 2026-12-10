React.useEffect(() => {
        let active = true;
        let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
        let ws: WebSocket | null = null;

        setDigits([]);
        setLatestPrice('---');
        setStatus('Connecting...');

        const connect = () => {
            if (!active) return;

            const socket = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');
            ws = socket;

            socket.onopen = () => {
                if (!active) return;
                setStatus('Live');
                socket.send(
                    JSON.stringify({
                        ticks_history: symbol,
                        end: 'latest',
                        count: tickCount,
                        style: 'ticks',
                        subscribe: 1,
                    })
                );
            };

            socket.onmessage = event => {
                if (!active) return;
                try {
                    const data = JSON.parse(event.data);
                    if (data.error) {
                        setStatus(`Error: ${data.error.message}`);
                        return;
                    }
                    const pipSize =
                        typeof data.pip_size === 'number'
                            ? data.pip_size
                            : data.tick?.pip_size ?? 2;

                    if (data.msg_type === 'history' && Array.isArray(data.history?.prices)) {
                        const prices: (number | string)[] = data.history.prices;
                        const parsed = prices.map(q => {
                            const s = Number(q).toFixed(Math.max(0, pipSize));
                            return Number(s[s.length - 1]) || 0;
                        });
                        setDigits(parsed.slice(-tickCount));
                        if (prices.length > 0) {
                            setLatestPrice(
                                Number(prices[prices.length - 1]).toFixed(Math.max(0, pipSize))
                            );
                        }
                    } else if (data.msg_type === 'tick' && data.tick?.quote !== undefined) {
                        const s = Number(data.tick.quote).toFixed(Math.max(0, pipSize));
                        const d = Number(s[s.length - 1]) || 0;
                        setLatestPrice(Number(data.tick.quote).toFixed(Math.max(0, pipSize)));
                        setDigits(prev => [...prev.slice(-(tickCount - 1)), d]);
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
    }, [symbol, tickCount]);

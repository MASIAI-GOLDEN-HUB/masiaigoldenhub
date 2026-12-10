// derivSocket.js
// One shared socket, one connection attempt at a time, a fresh OTP for every
// attempt, and exponential backoff with a retry cap.

// ---- CONFIG: fill these from where your app already stores them ----------
// (your repo has oauth.ts / storage.ts, which likely hold the token + account)
export const derivConfig = {
  appId: "YOUR_APP_ID",
  getToken: () => localStorage.getItem("YOUR_TOKEN_KEY"), // OAuth/PAT bearer token
  getAccountId: () => localStorage.getItem("YOUR_DEMO_ACCOUNT_ID"), // e.g. "DOT90004580"
};

// Trading socket: asks Deriv for a brand-new single-use OTP (valid 120s) and
// returns the full wss:// URL. Called again on every reconnect.
async function getTradingUrl() {
  const res = await fetch(
    `https://api.derivws.com/trading/v1/options/accounts/${derivConfig.getAccountId()}/otp`,
    {
      method: "POST",
      headers: {
        "Deriv-App-ID": derivConfig.appId,
        Authorization: `Bearer ${derivConfig.getToken()}`,
      },
    }
  );
  if (!res.ok) throw new Error(`OTP request failed: HTTP ${res.status}`);
  const { data } = await res.json();
  return data.url; // wss://api.derivws.com/trading/v1/options/ws/demo?otp=...
}

// Public socket: read-only market data (ticks, candles). NO login, NO OTP.
async function getPublicUrl() {
  return "wss://api.derivws.com/trading/v1/options/ws/public";
}

class DerivSocket {
  constructor(getUrl) {
    this.getUrl = getUrl;
    this.ws = null;
    this.connecting = null;        // in-flight connect promise (prevents races)
    this.retries = 0;
    this.maxRetries = 6;
    this.closedByUser = false;
    this.pingTimer = null;
    this.reqId = 1;
    this.pending = new Map();      // req_id -> {resolve, reject}
    this.subscriptions = [];       // payloads to re-send after a reconnect
    this.listeners = new Set();    // subscription/stream message handlers
  }

  // Safe to call from anywhere, any number of times.
  connect() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return Promise.resolve(this.ws);
    if (this.connecting) return this.connecting;   // reuse, never create a 2nd socket

    this.closedByUser = false;
    this.connecting = this._open().finally(() => { this.connecting = null; });
    return this.connecting;
  }

  async _open() {
    for (;;) {
      try {
        const url = await this.getUrl();           // new OTP each attempt
        const ws = await this._openOnce(url);
        this.ws = ws;
        this.retries = 0;
        this._startPing();
        this.subscriptions.forEach((p) => this._rawSend(p)); // restore streams
        return ws;
      } catch (err) {
        if (this.closedByUser) throw err;
        if (++this.retries > this.maxRetries) {
          throw new Error("Deriv connection failed after retries: " + err.message);
        }
        const delay = Math.min(30000, 1000 * 2 ** this.retries) + Math.random() * 500;
        console.warn(`[DerivSocket] retry ${this.retries} in ${Math.round(delay)}ms`, err.message);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  _openOnce(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      let opened = false;

      ws.onopen = () => { opened = true; resolve(ws); };
      ws.onmessage = (e) => this._onMessage(e);
      ws.onerror = () => { if (!opened) reject(new Error("socket error before open")); };
      ws.onclose = (e) => {
        // This is the line that tells you WHY the server dropped you.
        console.warn("[DerivSocket] closed", { code: e.code, reason: e.reason, clean: e.wasClean });
        this._stopPing();
        if (!opened) return reject(new Error(`closed before open (code ${e.code})`));
        if (this.ws === ws) this.ws = null;
        if (!this.closedByUser) this.connect().catch((err) => console.error(err)); // auto-reconnect
      };
    });
  }

  _onMessage(e) {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    const p = msg.req_id && this.pending.get(msg.req_id);
    if (p) {
      this.pending.delete(msg.req_id);
      msg.error ? p.reject(msg.error) : p.resolve(msg);
    }
    this.listeners.forEach((fn) => fn(msg));
  }

  _rawSend(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(payload));
  }

  // Request/response call, e.g. send({ ticks_history: "frxXAUUSD", ... })
  async send(payload) {
    await this.connect();
    const req_id = this.reqId++;
    return new Promise((resolve, reject) => {
      this.pending.set(req_id, { resolve, reject });
      this._rawSend({ ...payload, req_id });
    });
  }

  // Streaming call (ticks, candles); automatically re-sent after reconnects.
  async subscribe(payload, onMessage) {
    this.subscriptions.push({ ...payload, subscribe: 1 });
    if (onMessage) this.listeners.add(onMessage);
    await this.connect();
    this._rawSend({ ...payload, subscribe: 1 });
  }

  _startPing() {
    this._stopPing();
    this.pingTimer = setInterval(() => this._rawSend({ ping: 1 }), 25000); // keep-alive
  }
  _stopPing() { clearInterval(this.pingTimer); }

  close() {
    this.closedByUser = true;
    this._stopPing();
    this.ws && this.ws.close();
  }
}

// Export ONE instance of each for the entire app.
// Use publicSocket for charts/analysis (no OTP, no loop risk).
// Use tradingSocket only for balance, buying/selling, positions.
export const publicSocket = new DerivSocket(getPublicUrl);
export const tradingSocket = new DerivSocket(getTradingUrl);

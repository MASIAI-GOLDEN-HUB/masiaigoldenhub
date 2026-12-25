export interface BotTradeRequest {
  source: 'pro_ai' | 'ai_scanner' | 'manual_trader';
  symbol: string;
  contractType: 'DIGITOVER' | 'DIGITUNDER' | 'DIGITEVEN' | 'DIGITODD' | 'DIGITMATCH' | 'DIGITDIFF';
  barrier?: number;
  stake: number;
  duration?: number;
  durationUnit?: 't' | 's';
  martingaleMultiplier?: number;
  currency?: string;
}

export interface BotExecutionResult {
  ok: boolean;
  message: string;
  contractId?: number;
  buyPrice?: number;
  payout?: number;
}

const DERIV_WS_URL = 'wss://ws.derivws.com/websockets/v3?app_id=1089';

function getActiveDerivToken(): string | null {
  try {
    const direct =
      localStorage.getItem('active_loginid_token') ||
      localStorage.getItem('authToken') ||
      localStorage.getItem('deriv_token');
    if (direct && direct.trim()) return direct.trim();

    const accountsRaw = localStorage.getItem('client.accounts') || localStorage.getItem('accountsList');
    const activeId = localStorage.getItem('active_loginid');
    if (accountsRaw) {
      const parsed = JSON.parse(accountsRaw);
      if (activeId && parsed[activeId]?.token) return parsed[activeId].token;
      const firstKey = Object.keys(parsed)[0];
      if (firstKey && parsed[firstKey]?.token) return parsed[firstKey].token;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function getActiveCurrency(): string {
  return localStorage.getItem('active_currency') || localStorage.getItem('currency') || 'USD';
}

export async function executeTradeViaNormalBot(req: BotTradeRequest): Promise<BotExecutionResult> {
  const token = getActiveDerivToken();
  const currency = req.currency || getActiveCurrency();
  const duration = req.duration ?? 1;
  const durationUnit = req.durationUnit ?? 't';
  const stake = Number(req.stake) > 0 ? Number(req.stake) : 1;

  window.dispatchEvent(
    new CustomEvent('masiai:bot-execution', {
      detail: { state: 'running', request: req },
    })
  );

  if (!token) {
    const msg = 'Connect or authorize a Deriv account token before executing bot trades.';
    window.dispatchEvent(new CustomEvent('masiai:bot-execution', { detail: { state: 'error', message: msg } }));
    return { ok: false, message: msg };
  }

  return new Promise<BotExecutionResult>((resolve) => {
    let settled = false;
    const ws = new WebSocket(DERIV_WS_URL);

    const finish = (result: BotExecutionResult) => {
      if (settled) return;
      settled = true;
      window.dispatchEvent(
        new CustomEvent('masiai:bot-execution', {
          detail: { state: result.ok ? 'executed' : 'error', result },
        })
      );
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({ ok: false, message: 'Deriv execution timed out. Check connection and try again.' });
    }, 12000);

    ws.onopen = () => {
      ws.send(JSON.stringify({ authorize: token }));
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.error) {
          window.clearTimeout(timer);
          finish({ ok: false, message: data.error.message || 'Deriv API rejected the request.' });
          return;
        }

        if (data.msg_type === 'authorize') {
          const proposalPayload: Record<string, unknown> = {
            proposal: 1,
            amount: stake,
            basis: 'stake',
            contract_type: req.contractType,
            currency,
            duration,
            duration_unit: durationUnit,
            symbol: req.symbol,
          };

          if (
            (req.contractType === 'DIGITOVER' ||
              req.contractType === 'DIGITUNDER' ||
              req.contractType === 'DIGITMATCH' ||
              req.contractType === 'DIGITDIFF') &&
            typeof req.barrier === 'number'
          ) {
            proposalPayload.barrier = String(req.barrier);
          }

          ws.send(JSON.stringify(proposalPayload));
        } else if (data.msg_type === 'proposal' && data.proposal?.id) {
          ws.send(
            JSON.stringify({
              buy: data.proposal.id,
              price: Number(data.proposal.ask_price || stake),
            })
          );
        } else if (data.msg_type === 'buy' && data.buy) {
          window.clearTimeout(timer);
          finish({
            ok: true,
            message: `Bought ${req.contractType}${
              typeof req.barrier === 'number' ? ` (${req.barrier})` : ''
            } on ${req.symbol} for ${data.buy.buy_price} ${currency}`,
            contractId: data.buy.contract_id,
            buyPrice: Number(data.buy.buy_price),
            payout: Number(data.buy.payout),
          });
        }
      } catch {
        window.clearTimeout(timer);
        finish({ ok: false, message: 'Failed to parse Deriv WebSocket response.' });
      }
    };

    ws.onerror = () => {
      window.clearTimeout(timer);
      finish({ ok: false, message: 'WebSocket connection error while executing bot trade.' });
    };
  });
}

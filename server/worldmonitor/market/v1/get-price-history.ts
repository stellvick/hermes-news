/**
 * RPC: GetPriceHistory
 * Dated daily closes from Yahoo Finance for up to four symbols already carried
 * by the commodity, market and Gulf quote sets.
 */

import type {
  ServerContext,
  GetPriceHistoryRequest,
  GetPriceHistoryResponse,
  PriceSeries,
} from '../../../../src/generated/server/worldmonitor/market/v1/service_server';
import commodityConfig from '../../../../scripts/shared/commodities.json';
import stockConfig from '../../../../shared/stocks.json';
import gulfConfig from '../../../../scripts/shared/gulf.json';
import { UPSTREAM_TIMEOUT_MS, type YahooChartResponse } from './_shared';
import { CHROME_UA, yahooGate } from '../../../_shared/constants';
import { cachedFetchJson } from '../../../_shared/redis';
import { markNoStoreFallbackResponse } from '../../../_shared/response-headers';

const CACHE_TTL_SECONDS = 3 * 60 * 60;
const DEFAULT_RANGE = '3mo';
// The widget relay abandons a data fetch after 15 s; answer before that with
// whatever finished. Same NODE_TEST_CONTEXT knob as yahooGate.
const RESPONSE_BUDGET_MS = process.env.NODE_TEST_CONTEXT ? 300 : 12_000;
const FETCH_TIMEOUT_MS = process.env.NODE_TEST_CONTEXT ? 500 : UPSTREAM_TIMEOUT_MS;

// Commodities come last so their names win where a symbol is listed twice (CL=F).
export const TRACKED_SYMBOL_NAMES: ReadonlyMap<string, string> = new Map(
  [...gulfConfig.symbols, ...stockConfig.auxiliarySymbols, ...stockConfig.symbols, ...commodityConfig.commodities]
    .map(({ symbol, name }) => [symbol, name]),
);

const NASDAQ_RANGE_DAYS: Record<string, number> = {
  '1d': 10, '5d': 20, '1mo': 45, '3mo': 120, '6mo': 200, '1y': 380, '2y': 740, '5y': 1900,
};

/**
 * HERMES NEWS FORK: reserva para quando o Yahoo responde 429 ao IP do servidor.
 * Devolve o mesmo par (timestamps, closes) a partir da API pública da NASDAQ.
 */
async function fetchNasdaqSeries(symbol: string, range: string): Promise<{ timestamps: number[]; closes: number[] } | null> {
  const days = NASDAQ_RANGE_DAYS[range] ?? 200;
  const from = new Date(Date.now() - days * 86_400_000);
  const fromDate = `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, '0')}-${String(from.getUTCDate()).padStart(2, '0')}`;
  const upper = symbol.trim().toUpperCase();
  for (const assetClass of ['stocks', 'etf', 'index'] as const) {
    try {
      const res = await fetch(
        `https://api.nasdaq.com/api/quote/${encodeURIComponent(upper)}/historical?assetclass=${assetClass}&fromdate=${fromDate}&limit=9999`,
        { headers: { 'User-Agent': CHROME_UA, Accept: 'application/json' }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
      );
      if (!res.ok) continue;
      const payload = await res.json() as { data?: { tradesTable?: { rows?: Array<Record<string, unknown>> } } };
      const rows = payload?.data?.tradesTable?.rows;
      if (!Array.isArray(rows) || rows.length < 2) continue;
      const points: Array<{ t: number; c: number }> = [];
      for (const row of rows) {
        const dateMatch = typeof row.date === 'string' ? row.date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) : null;
        const closeRaw = typeof row.close === 'string' ? Number(row.close.replace(/[$,%\s]/g, '')) : NaN;
        if (!dateMatch || !Number.isFinite(closeRaw) || closeRaw <= 0) continue;
        const t = Date.UTC(Number(dateMatch[3]), Number(dateMatch[1]) - 1, Number(dateMatch[2]), 20, 0, 0);
        points.push({ t, c: closeRaw });
      }
      if (points.length < 2) continue;
      points.sort((a, b) => a.t - b.t);
      return { timestamps: points.map((p) => p.t), closes: points.map((p) => p.c) };
    } catch {
      continue;
    }
  }
  return null;
}

function fetchSeries(symbol: string, name: string, range: string): Promise<PriceSeries | null> {
  return cachedFetchJson<PriceSeries>(`market:price-history:v1:${symbol}:${range}`, CACHE_TTL_SECONDS, async () => {
    try {
      await yahooGate();
      const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`,
        { headers: { 'User-Agent': CHROME_UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
      );
      if (res.ok) {
        const data: YahooChartResponse = await res.json();
        const result = data?.chart?.result?.[0];
        const rawCloses = result?.indicators?.quote?.[0]?.close ?? [];
        const timestamps: number[] = [];
        const closes: number[] = [];
        (result?.timestamp ?? []).forEach((seconds, i) => {
          const close = rawCloses[i];
          if (typeof close !== 'number' || !Number.isFinite(close)) return;
          timestamps.push(seconds * 1000);
          closes.push(close);
        });
        // Yahoo serves some local Gulf indices (^TASI.SR, DFMGI.AE) as a single
        // current bar at every range; one point is not a history.
        if (closes.length >= 2) {
          return { symbol, name, currency: result?.meta?.currency || 'USD', timestamps, closes };
        }
      }
    } catch {
      // cai para a reserva
    }

    // HERMES NEWS FORK: Yahoo fora (429/timeout) → NASDAQ.
    const fallback = await fetchNasdaqSeries(symbol, range);
    if (!fallback) return null;
    return { symbol, name, currency: 'USD', timestamps: fallback.timestamps, closes: fallback.closes };
  });
}

export async function getPriceHistory(
  ctx: ServerContext,
  req: GetPriceHistoryRequest,
): Promise<GetPriceHistoryResponse> {
  const range = req.range || DEFAULT_RANGE;
  const requested = [...new Set(req.symbols.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean))];

  let budget: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<null>((resolve) => { budget = setTimeout(() => resolve(null), RESPONSE_BUDGET_MS); });
  const results = await Promise.all(requested.map(async (symbol) => {
    const name = TRACKED_SYMBOL_NAMES.get(symbol);
    if (!name) return { symbol, series: null, tracked: false };
    const series = await Promise.race([fetchSeries(symbol, name, range).catch(() => null), expired]);
    return { symbol, series, tracked: true };
  }));
  clearTimeout(budget);

  const response: GetPriceHistoryResponse = {
    range,
    series: results.flatMap((r) => (r.series ? [r.series] : [])),
    unavailable: results.filter((r) => !r.series).map((r) => r.symbol),
  };
  // A tracked symbol missing here is a transient upstream failure or a timeout;
  // keep it out of the CDN so it is retried after Redis's short negative cache.
  return results.some((r) => r.tracked && !r.series) ? markNoStoreFallbackResponse(ctx.request, response) : response;
}

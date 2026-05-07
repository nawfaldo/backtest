/**
 * Re-aggregate 1-minute candles into larger timeframe candles.
 *
 * @param {Array<{time: number, open: number, high: number, low: number, close: number}>} candles1m
 * @param {number} timeframeMinutes - Target timeframe in minutes (1, 5, 15, 60, 240, 1440)
 * @returns {Array<{time: number, open: number, high: number, low: number, close: number}>}
 */
export function aggregateCandles(candles1m, timeframeMinutes) {
  if (!candles1m || candles1m.length === 0) return [];
  if (timeframeMinutes <= 1) return candles1m;

  const tfSeconds = timeframeMinutes * 60;
  const result = [];
  let current = null;
  let currentBucket = 0;

  for (const c of candles1m) {
    const bucket = Math.floor(c.time / tfSeconds) * tfSeconds;

    if (!current || bucket !== currentBucket) {
      if (current) result.push(current);
      currentBucket = bucket;
      current = {
        time: bucket,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      };
    } else {
      current.high = Math.max(current.high, c.high);
      current.low = Math.min(current.low, c.low);
      current.close = c.close;
    }
  }

  if (current) result.push(current);
  return result;
}

export const TIMEFRAMES = [
  { label: '1m', minutes: 1 },
  { label: '5m', minutes: 5 },
  { label: '15m', minutes: 15 },
  { label: '1H', minutes: 60 },
  { label: '4H', minutes: 240 },
  { label: '1D', minutes: 1440 },
];

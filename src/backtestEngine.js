/**
 * Backtest Engine — processes strategy signals with lot sizes.
 *
 * Signal flow:
 *   buy  when FLAT   → opens LONG
 *   sell when FLAT   → opens SHORT
 *   sell when LONG   → closes LONG (goes flat, PnL recorded)
 *   buy  when SHORT  → closes SHORT (goes flat, PnL recorded)
 *   buy  when LONG   → ignored (already long)
 *   sell when SHORT  → ignored (already short)
 *
 * PnL = (exitPrice - entryPrice) × lot - commission   (long)
 *      = (entryPrice - exitPrice) × lot - commission   (short)
 */

export function processSignals(signals, initialBalance, options = {}) {
  const slip = options.slippageEnabled !== false ? (options.slippage || 0.5) : 0;
  const comm = options.commissionEnabled !== false ? (options.commission || 2) : 0;
  const defaultLot = options.defaultLot || 1;

  let balance = initialBalance;
  let position = null; // null = flat, { type, entryPrice, entryTime, lot }
  let peakBalance = initialBalance;
  let maxDrawdown = 0;
  const trades = [];

  for (const sig of signals) {
    let execPrice = sig.price;
    const lot = sig.lot || defaultLot;

    if (sig.action === 'buy') {
      execPrice += slip;

      if (position && position.type === 'short') {
        // Close short → go flat
        const pnl = (position.entryPrice - execPrice) * position.lot - comm;
        balance += pnl;
        trades.push({
          type: 'short', lot: position.lot,
          entryTime: position.entryTime, entryPrice: position.entryPrice,
          exitTime: sig.time, exitPrice: execPrice, pnl, balance,
        });
        position = null; // flat
      } else if (!position) {
        // Flat → open long
        position = { type: 'long', entryPrice: execPrice, entryTime: sig.time, lot };
      }
      // If already long → ignore

    } else if (sig.action === 'sell') {
      execPrice -= slip;

      if (position && position.type === 'long') {
        // Close long → go flat
        const pnl = (execPrice - position.entryPrice) * position.lot - comm;
        balance += pnl;
        trades.push({
          type: 'long', lot: position.lot,
          entryTime: position.entryTime, entryPrice: position.entryPrice,
          exitTime: sig.time, exitPrice: execPrice, pnl, balance,
        });
        position = null; // flat
      } else if (!position) {
        // Flat → open short
        position = { type: 'short', entryPrice: execPrice, entryTime: sig.time, lot };
      }
      // If already short → ignore
    }

    peakBalance = Math.max(peakBalance, balance);
    const dd = ((peakBalance - balance) / peakBalance) * 100;
    maxDrawdown = Math.max(maxDrawdown, dd);
  }

  // Generate markers from trades: open arrow with PnL, close arrow plain
  const markers = [];
  for (const t of trades) {
    const isBuy = t.type === 'long';
    const pnlText = t.pnl >= 0 ? `+${t.pnl.toFixed(1)}` : t.pnl.toFixed(1);

    // Open arrow — shows PnL result
    markers.push({
      time: t.entryTime,
      position: 'inBar',
      color: isBuy ? '#22c55e' : '#ef4444',
      shape: isBuy ? 'arrowUp' : 'arrowDown',
      text: pnlText,
    });

    // Close arrow — no text
    if (t.exitTime) {
      markers.push({
        time: t.exitTime,
        position: 'inBar',
        color: isBuy ? '#ef4444' : '#22c55e',
        shape: isBuy ? 'arrowDown' : 'arrowUp',
        text: '',
      });
    }
  }

  const wins = trades.filter((t) => t.pnl > 0).length;

  return {
    trades,
    markers,
    metrics: {
      initialBalance,
      finalBalance: balance,
      totalTrades: trades.length,
      wins,
      losses: trades.length - wins,
      winRate: trades.length > 0 ? (wins / trades.length) * 100 : 0,
      maxDrawdown,
      growthPct: ((balance - initialBalance) / initialBalance) * 100,
      totalPnl: balance - initialBalance,
    },
  };
}

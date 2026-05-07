const Database = require('better-sqlite3');
const path = require('path');

let db = null;

function getDb(appDir) {
  if (db) return db;
  const dbPath = path.join(appDir, 'backtest.db');
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  initTables();
  return db;
}

function initTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS backtest_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      strategy TEXT NOT NULL,
      symbol TEXT NOT NULL,
      timeframe INTEGER NOT NULL,
      start_date TEXT,
      end_date TEXT,
      initial_balance REAL,
      final_balance REAL,
      total_trades INTEGER,
      wins INTEGER,
      losses INTEGER,
      win_rate REAL,
      max_drawdown REAL,
      growth_pct REAL,
      total_pnl REAL,
      slippage REAL,
      commission REAL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backtest_trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      type TEXT,
      lot REAL DEFAULT 1,
      entry_time INTEGER,
      entry_price REAL,
      exit_time INTEGER,
      exit_price REAL,
      pnl REAL,
      balance REAL,
      FOREIGN KEY (run_id) REFERENCES backtest_runs(id) ON DELETE CASCADE
    );
  `);
}

function saveRun(appDir, params, metrics, trades) {
  const d = getDb(appDir);

  const insertRun = d.prepare(`
    INSERT INTO backtest_runs (strategy, symbol, timeframe, start_date, end_date,
      initial_balance, final_balance, total_trades, wins, losses, win_rate,
      max_drawdown, growth_pct, total_pnl, slippage, commission)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertTrade = d.prepare(`
    INSERT INTO backtest_trades (run_id, type, lot, entry_time, entry_price, exit_time, exit_price, pnl, balance)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const runResult = insertRun.run(
    params.strategy, params.symbol, params.timeframe,
    params.startDate, params.endDate,
    metrics.initialBalance, metrics.finalBalance,
    metrics.totalTrades, metrics.wins, metrics.losses, metrics.winRate,
    metrics.maxDrawdown, metrics.growthPct, metrics.totalPnl,
    params.slippage || 0, params.commission || 0
  );

  const runId = runResult.lastInsertRowid;

  const batchInsert = d.transaction((tradeList) => {
    for (const t of tradeList) {
      insertTrade.run(runId, t.type, t.lot || 1, t.entryTime, t.entryPrice, t.exitTime, t.exitPrice, t.pnl, t.balance);
    }
  });
  batchInsert(trades);

  return runId;
}

function listRuns(appDir) {
  const d = getDb(appDir);
  return d.prepare('SELECT * FROM backtest_runs ORDER BY created_at DESC LIMIT 50').all();
}

function getRun(appDir, runId) {
  const d = getDb(appDir);
  const run = d.prepare('SELECT * FROM backtest_runs WHERE id = ?').get(runId);
  const trades = d.prepare('SELECT * FROM backtest_trades WHERE run_id = ? ORDER BY entry_time').all(runId);
  return { run, trades };
}

function deleteRun(appDir, runId) {
  const d = getDb(appDir);
  d.prepare('DELETE FROM backtest_trades WHERE run_id = ?').run(runId);
  d.prepare('DELETE FROM backtest_runs WHERE id = ?').run(runId);
}

module.exports = { saveRun, listRuns, getRun, deleteRun };

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { spawn } = require('child_process');
const database = require('./database');

const isDev = !app.isPackaged;

// Cache for 1-minute candles per symbol
const candleCache = {};

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0a0e17',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    win.loadURL('http://localhost:5173');
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  return win;
}

/**
 * Parse a single CSV line into a tick's price and timestamp.
 * Returns null if the line is invalid.
 */
function parseLine(line) {
  // Skip header
  if (line.startsWith('<') || line.startsWith('DATE')) return null;

  // Support both tab and comma delimiters
  const delimiter = line.includes('\t') ? '\t' : ',';
  const parts = line.split(delimiter);
  if (parts.length < 4) return null;

  const dateStr = parts[0].trim();   // 2026.01.01
  const timeStr = parts[1].trim();   // 23:00:01.428
  const bid = parseFloat(parts[2]);
  const ask = parseFloat(parts[3]);

  if (!dateStr || !timeStr) return null;

  // Parse date
  const dp = dateStr.split('.');
  if (dp.length !== 3) return null;

  // Parse time
  const tp = timeStr.split(':');
  if (tp.length < 3) return null;
  const secMs = tp[2].split('.');

  const dt = new Date(Date.UTC(
    parseInt(dp[0]), parseInt(dp[1]) - 1, parseInt(dp[2]),
    parseInt(tp[0]), parseInt(tp[1]), parseInt(secMs[0]),
    secMs.length > 1 ? parseInt(secMs[1]) : 0
  ));

  const timestamp = dt.getTime();
  if (isNaN(timestamp)) return null;

  // Use bid as primary price
  let price = bid;
  if (!price || isNaN(price)) price = ask;
  if (!price || isNaN(price)) return null;

  return { timestamp, price };
}

/**
 * Stream-parse a CSV file and aggregate ticks into 1-minute candles.
 * This avoids loading the entire file into memory.
 */
function streamParseCSV(filePath, win) {
  return new Promise((resolve, reject) => {
    const candles = [];
    const TF_MS = 60 * 1000; // 1 minute in ms
    let currentCandle = null;
    let currentBucket = 0;
    let lineCount = 0;
    let tickCount = 0;

    const stream = fs.createReadStream(filePath, { encoding: 'utf-8', highWaterMark: 1024 * 1024 });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

    rl.on('line', (line) => {
      lineCount++;

      // Send progress every 500k lines
      if (lineCount % 500000 === 0 && win && !win.isDestroyed()) {
        win.webContents.send('load-progress', {
          lines: lineCount,
          ticks: tickCount,
          candles: candles.length,
        });
      }

      const tick = parseLine(line);
      if (!tick) return;

      tickCount++;
      const bucket = Math.floor(tick.timestamp / TF_MS) * TF_MS;

      if (!currentCandle || bucket !== currentBucket) {
        if (currentCandle) candles.push(currentCandle);
        currentBucket = bucket;
        currentCandle = {
          time: Math.floor(bucket / 1000), // seconds for Lightweight Charts
          open: tick.price,
          high: tick.price,
          low: tick.price,
          close: tick.price,
        };
      } else {
        currentCandle.high = Math.max(currentCandle.high, tick.price);
        currentCandle.low = Math.min(currentCandle.low, tick.price);
        currentCandle.close = tick.price;
      }
    });

    rl.on('close', () => {
      if (currentCandle) candles.push(currentCandle);
      resolve({ candles, tickCount, lineCount });
    });

    rl.on('error', (err) => {
      reject(err);
    });
  });
}

// ---- IPC Handlers ----

ipcMain.handle('list-symbols', async () => {
  const dataDir = path.join(__dirname, '..', 'data');
  try {
    const files = fs.readdirSync(dataDir);
    return files.filter((f) => f.endsWith('.csv')).map((f) => f.replace('.csv', ''));
  } catch (err) {
    console.error('Error reading data directory:', err);
    return [];
  }
});

ipcMain.handle('load-csv', async (event, symbol) => {
  const filePath = path.join(__dirname, '..', 'data', `${symbol}.csv`);
  const win = BrowserWindow.fromWebContents(event.sender);

  try {
    if (!fs.existsSync(filePath)) {
      return { success: false, error: `File not found: ${symbol}.csv` };
    }

    // Check cache
    if (candleCache[symbol]) {
      return { success: true, ...candleCache[symbol] };
    }

    console.log(`Streaming ${symbol}.csv...`);
    const result = await streamParseCSV(filePath, win);
    console.log(`Done: ${result.tickCount.toLocaleString()} ticks → ${result.candles.length.toLocaleString()} 1m candles`);

    // Cache it
    candleCache[symbol] = result;

    return { success: true, ...result };
  } catch (err) {
    console.error(`Error reading CSV for ${symbol}:`, err);
    return { success: false, error: err.message };
  }
});

// ---- Strategy CRUD ----

const strategiesDir = path.join(__dirname, '..', 'strategies');

function ensureStrategiesDir() {
  if (!fs.existsSync(strategiesDir)) {
    fs.mkdirSync(strategiesDir, { recursive: true });
  }
}

ipcMain.handle('list-strategies', async () => {
  ensureStrategiesDir();
  try {
    const files = fs.readdirSync(strategiesDir);
    return files
      .filter((f) => f.endsWith('.py'))
      .map((f) => {
        const filePath = path.join(strategiesDir, f);
        const stats = fs.statSync(filePath);
        return {
          name: f.replace('.py', ''),
          modified: stats.mtime.toISOString(),
          size: stats.size,
        };
      })
      .sort((a, b) => new Date(b.modified) - new Date(a.modified));
  } catch (err) {
    console.error('Error listing strategies:', err);
    return [];
  }
});

ipcMain.handle('load-strategy', async (_event, name) => {
  const filePath = path.join(strategiesDir, `${name}.py`);
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return { success: true, content };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('save-strategy', async (_event, name, content) => {
  ensureStrategiesDir();
  const filePath = path.join(strategiesDir, `${name}.py`);
  try {
    fs.writeFileSync(filePath, content, 'utf-8');
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('delete-strategy', async (_event, name) => {
  const filePath = path.join(strategiesDir, `${name}.py`);
  try {
    fs.unlinkSync(filePath);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('rename-strategy', async (_event, oldName, newName) => {
  const oldPath = path.join(strategiesDir, `${oldName}.py`);
  const newPath = path.join(strategiesDir, `${newName}.py`);
  try {
    if (fs.existsSync(newPath)) {
      return { success: false, error: 'A strategy with that name already exists' };
    }
    fs.renameSync(oldPath, newPath);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ---- Backtest ----

function aggregateCandlesServer(candles1m, tfMinutes) {
  if (!candles1m || candles1m.length === 0) return [];
  if (tfMinutes <= 1) return candles1m;
  const tfSec = tfMinutes * 60;
  const result = [];
  let cur = null, bucket = 0;
  for (const c of candles1m) {
    const b = Math.floor(c.time / tfSec) * tfSec;
    if (!cur || b !== bucket) {
      if (cur) result.push(cur);
      bucket = b;
      cur = { time: b, open: c.open, high: c.high, low: c.low, close: c.close };
    } else {
      cur.high = Math.max(cur.high, c.high);
      cur.low = Math.min(cur.low, c.low);
      cur.close = c.close;
    }
  }
  if (cur) result.push(cur);
  return result;
}

ipcMain.handle('run-backtest', async (event, params) => {
  const { strategy, symbol, timeframe, startDate, endDate } = params;
  const win = BrowserWindow.fromWebContents(event.sender);
  const send = (pct, msg) => { if (win && !win.isDestroyed()) win.webContents.send('backtest-progress', { pct, msg }); };

  try {
    // 1. Get 1m candles
    send(5, 'Loading candle data...');
    let data1m;
    if (candleCache[symbol]) {
      data1m = candleCache[symbol].candles;
      send(40, 'Candle data loaded from cache');
    } else {
      const filePath = path.join(__dirname, '..', 'data', `${symbol}.csv`);
      if (!fs.existsSync(filePath)) return { success: false, error: `${symbol}.csv not found` };
      send(10, `Streaming ${symbol}.csv...`);
      const parsed = await streamParseCSV(filePath, win);
      candleCache[symbol] = parsed;
      data1m = parsed.candles;
      send(40, `${parsed.tickCount.toLocaleString()} ticks loaded`);
    }

    // 2. Aggregate
    send(50, 'Aggregating candles...');
    let candles = aggregateCandlesServer(data1m, timeframe);

    // 3. Filter by date
    if (startDate) {
      const s = Math.floor(new Date(startDate + 'T00:00:00Z').getTime() / 1000);
      candles = candles.filter((c) => c.time >= s);
    }
    if (endDate) {
      const e = Math.floor(new Date(endDate + 'T23:59:59Z').getTime() / 1000);
      candles = candles.filter((c) => c.time <= e);
    }
    if (candles.length === 0) return { success: false, error: 'No candles in date range' };

    // 4. Run Python strategy
    send(60, 'Running strategy...');
    const strategyPath = path.join(strategiesDir, `${strategy}.py`);
    const runnerPath = path.join(__dirname, 'runner.py');

    const signals = await new Promise((resolve, reject) => {
      const proc = spawn('python3', [runnerPath, strategyPath]);
      let stdout = '', stderr = '';
      proc.stdout.on('data', (d) => { stdout += d; });
      proc.stderr.on('data', (d) => { stderr += d; });
      proc.on('close', (code) => {
        if (code !== 0) return reject(new Error(stderr || `Python exited with code ${code}`));
        try {
          const result = JSON.parse(stdout);
          if (result.error) return reject(new Error(result.error));
          resolve(result.signals || []);
        } catch (e) { reject(new Error('Failed to parse Python output')); }
      });
      proc.stdin.write(JSON.stringify({ candles }));
      proc.stdin.end();
    });

    send(100, 'Done');
    return { success: true, candles, signals };
  } catch (err) {
    console.error('Backtest error:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('save-backtest', async (_event, params, metrics, trades) => {
  try {
    const appDir = path.join(__dirname, '..');
    const runId = database.saveRun(appDir, params, metrics, trades);
    return { success: true, runId };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('list-backtest-runs', async () => {
  try {
    const appDir = path.join(__dirname, '..');
    return database.listRuns(appDir);
  } catch (err) { return []; }
});

ipcMain.handle('get-backtest-run', async (_event, runId) => {
  try {
    const appDir = path.join(__dirname, '..');
    return database.getRun(appDir, runId);
  } catch (err) { return null; }
});

ipcMain.handle('delete-backtest-run', async (_event, runId) => {
  try {
    const appDir = path.join(__dirname, '..');
    database.deleteRun(appDir, runId);
    return { success: true };
  } catch (err) { return { success: false, error: err.message }; }
});

ipcMain.handle('get-backtest-candles', async (event, params) => {
  const { symbol, timeframe, startDate, endDate } = params;
  const win = BrowserWindow.fromWebContents(event.sender);
  try {
    let data1m;
    if (candleCache[symbol]) {
      data1m = candleCache[symbol].candles;
    } else {
      const filePath = path.join(__dirname, '..', 'data', `${symbol}.csv`);
      if (!fs.existsSync(filePath)) return { success: false, error: 'CSV not found' };
      const parsed = await streamParseCSV(filePath, win);
      candleCache[symbol] = parsed;
      data1m = parsed.candles;
    }
    let candles = aggregateCandlesServer(data1m, timeframe);
    if (startDate) { const s = Math.floor(new Date(startDate + 'T00:00:00Z').getTime() / 1000); candles = candles.filter(c => c.time >= s); }
    if (endDate) { const e = Math.floor(new Date(endDate + 'T23:59:59Z').getTime() / 1000); candles = candles.filter(c => c.time <= e); }
    return { success: true, candles };
  } catch (err) { return { success: false, error: err.message }; }
});


// ---- App lifecycle ----

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

import './style.css';
import { createChart } from 'lightweight-charts';
import { aggregateCandles } from './candleAggregator.js';
import { ChartManager } from './chartManager.js';
import { Toolbar } from './toolbar.js';
import { StrategyEditor } from './strategyEditor.js';
import { processSignals } from './backtestEngine.js';

class App {
  constructor() {
    this.toolbar = null;
    this.chartManager = null;
    this.candles1m = [];
    this._chartInitialized = false;
    this.editor = null;
    this._editingStrategy = null;
    this._resultsChart = null;
    this._lastBacktestData = null; // { params, candles, metrics, trades, markers }
    this._setupHome();
    this._setupProgress();
  }

  _switchView(viewId) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById(`view-${viewId}`)?.classList.add('active');
  }

  // ===== PROGRESS =====
  _setupProgress() {
    window.api.onBacktestProgress(({ pct, msg }) => {
      const bar = document.getElementById('bt-progress');
      const fill = document.getElementById('bt-progress-fill');
      const text = document.getElementById('bt-progress-text');
      if (bar && fill && text) {
        bar.classList.remove('hidden');
        fill.style.width = `${pct}%`;
        text.textContent = msg;
      }
    });
  }

  _hideProgress() {
    const bar = document.getElementById('bt-progress');
    if (bar) bar.classList.add('hidden');
  }

  // ===== HOME =====
  _setupHome() {
    document.getElementById('btn-new-strategy').addEventListener('click', () => this._openEditor(null));
    document.getElementById('btn-run-backtest').addEventListener('click', () => this._runBacktest());
    document.getElementById('btn-results-back').addEventListener('click', () => {
      this._switchView('home');
      if (this._resultsChart) { this._resultsChart.destroy(); this._resultsChart = null; }
      if (this._equityChart) { this._equityChart.remove(); this._equityChart = null; }
    });
    this._loadStrategyList();
    this._loadFormDropdowns();
    this._loadSavedRuns();
  }

  async _loadStrategyList() {
    const listEl = document.getElementById('strategy-list');
    const strategies = await window.api.listStrategies();
    if (strategies.length === 0) { listEl.innerHTML = '<div class="strategy-empty">No strategies yet</div>'; return; }
    listEl.innerHTML = strategies.map((s) => `
      <div class="strategy-item" data-name="${s.name}">
        <div class="strategy-item-info">
          <span class="strategy-item-name">${s.name}</span>
          <span class="strategy-item-meta">${this._fmtDate(new Date(s.modified))}</span>
        </div>
        <div class="strategy-item-actions">
          <button class="btn-icon" data-action="edit" data-name="${s.name}" title="Edit">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M11 4H4C3.45 4 3 4.45 3 5V20C3 20.55 3.45 21 4 21H19C19.55 21 20 20.55 20 20V13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M18.5 2.5C19.33 1.67 20.67 1.67 21.5 2.5C22.33 3.33 22.33 4.67 21.5 5.5L12 15L8 16L9 12L18.5 2.5Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <button class="btn-icon danger" data-action="delete" data-name="${s.name}" title="Delete">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M3 6H21M8 6V4C8 3.45 8.45 3 9 3H15C15.55 3 16 3.45 16 4V6M19 6V20C19 20.55 18.55 21 18 21H6C5.45 21 5 20.55 5 20V6H19Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
      </div>
    `).join('');
    listEl.querySelectorAll('.strategy-item-info').forEach((el) => {
      el.addEventListener('click', () => this._openEditor(el.closest('.strategy-item').dataset.name));
    });
    listEl.querySelectorAll('[data-action="edit"]').forEach((b) => {
      b.addEventListener('click', (e) => { e.stopPropagation(); this._openEditor(b.dataset.name); });
    });
    listEl.querySelectorAll('[data-action="delete"]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation(); await window.api.deleteStrategy(b.dataset.name);
        this._loadStrategyList(); this._loadFormDropdowns();
      });
    });
  }

  async _loadFormDropdowns() {
    const [strategies, symbols] = await Promise.all([window.api.listStrategies(), window.api.listSymbols()]);
    document.getElementById('bt-strategy').innerHTML = strategies.map((s) => `<option value="${s.name}">${s.name}</option>`).join('');
    document.getElementById('bt-symbol').innerHTML = symbols.map((s) => `<option value="${s}">${s}</option>`).join('');
  }

  async _loadSavedRuns() {
    const listEl = document.getElementById('saved-runs-list');
    const runs = await window.api.listBacktestRuns();
    if (runs.length === 0) { listEl.innerHTML = '<div class="strategy-empty">No saved backtests</div>'; return; }
    listEl.innerHTML = runs.map((r) => `
      <div class="strategy-item" data-id="${r.id}">
        <div class="strategy-item-info">
          <span class="strategy-item-name">${r.strategy} · ${r.symbol}</span>
          <span class="strategy-item-meta">${r.growth_pct >= 0 ? '+' : ''}${r.growth_pct.toFixed(2)}% · ${r.total_trades} trades · ${new Date(r.created_at).toLocaleDateString()}</span>
        </div>
        <div class="strategy-item-actions">
          <button class="btn-icon danger" data-action="delete-run" data-id="${r.id}" title="Delete">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M3 6H21M8 6V4C8 3.45 8.45 3 9 3H15C15.55 3 16 3.45 16 4V6M19 6V20C19 20.55 18.55 21 18 21H6C5.45 21 5 20.55 5 20V6H19Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
      </div>
    `).join('');
    listEl.querySelectorAll('.strategy-item-info').forEach((el) => {
      el.addEventListener('click', () => this._viewSavedRun(parseInt(el.closest('.strategy-item').dataset.id)));
    });
    listEl.querySelectorAll('[data-action="delete-run"]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation(); await window.api.deleteBacktestRun(parseInt(b.dataset.id));
        this._loadSavedRuns();
      });
    });
  }

  async _viewSavedRun(runId) {
    const data = await window.api.getBacktestRun(runId);
    if (!data || !data.run) return;
    const r = data.run;
    const trades = data.trades.map((t) => ({
      type: t.type, lot: t.lot || 1, entryTime: t.entry_time, entryPrice: t.entry_price,
      exitTime: t.exit_time, exitPrice: t.exit_price, pnl: t.pnl, balance: t.balance,
    }));
    const metrics = {
      initialBalance: r.initial_balance, finalBalance: r.final_balance,
      totalTrades: r.total_trades, wins: r.wins, losses: r.losses,
      winRate: r.win_rate, maxDrawdown: r.max_drawdown,
      growthPct: r.growth_pct, totalPnl: r.total_pnl,
    };
    // Generate markers from trades — PnL at open arrow, plain close arrow
    const markers = [];
    trades.forEach((t) => {
      const isBuy = t.type === 'long';
      const pnlText = t.pnl >= 0 ? `+${t.pnl.toFixed(1)}` : t.pnl.toFixed(1);
      markers.push({ time: t.entryTime, position: 'inBar', color: isBuy ? '#22c55e' : '#ef4444', shape: isBuy ? 'arrowUp' : 'arrowDown', text: pnlText });
      if (t.exitTime) markers.push({ time: t.exitTime, position: 'inBar', color: isBuy ? '#ef4444' : '#22c55e', shape: isBuy ? 'arrowDown' : 'arrowUp', text: '' });
    });
    // Get candles
    const candleResult = await window.api.getBacktestCandles({ symbol: r.symbol, timeframe: r.timeframe, startDate: r.start_date, endDate: r.end_date });
    const candles = candleResult.success ? candleResult.candles : [];
    document.getElementById('btn-save-backtest').style.display = 'none';
    this._showResults(candles, markers, trades, metrics, `${r.strategy} · ${r.symbol}`);
  }

  _fmtDate(d) {
    const diff = Date.now() - d;
    const m = Math.floor(diff / 60000);
    if (m < 1) return 'Just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  }

  // ===== EDITOR =====
  async _openEditor(name) {
    this._editingStrategy = name;
    const inp = document.getElementById('strategy-name-input');
    let content = '';
    if (name) { inp.value = name; const r = await window.api.loadStrategy(name); if (r.success) content = r.content; }
    else { inp.value = ''; content = '# New Strategy\n\ndef run(candles):\n    """\n    candles: list of {time, open, high, low, close}\n    return: list of {time, action: "buy"|"sell", price}\n    """\n    signals = []\n    # Your logic here\n    return signals\n'; }
    if (!this.editor) this.editor = new StrategyEditor('editor-container');
    this.editor.init(content);
    document.getElementById('btn-editor-back').onclick = () => { this._switchView('home'); this._loadStrategyList(); this._loadFormDropdowns(); };
    document.getElementById('btn-save-strategy').onclick = () => this._saveStrategy();
    this._switchView('editor');
    if (!name) setTimeout(() => inp.focus(), 100);
  }

  async _saveStrategy() {
    const inp = document.getElementById('strategy-name-input');
    const name = inp.value.trim();
    if (!name) { inp.focus(); inp.style.borderColor = '#ef4444'; setTimeout(() => inp.style.borderColor = '', 1500); return; }
    if (this._editingStrategy && this._editingStrategy !== name) await window.api.renameStrategy(this._editingStrategy, name);
    const r = await window.api.saveStrategy(name, this.editor.getContent());
    if (r.success) { this._editingStrategy = name; const b = document.getElementById('btn-save-strategy'); b.style.background = '#22c55e'; setTimeout(() => b.style.background = '', 600); }
  }

  // ===== BACKTEST =====
  async _runBacktest() {
    const statusEl = document.getElementById('bt-status');
    const btnEl = document.getElementById('btn-run-backtest');
    const strategy = document.getElementById('bt-strategy').value;
    const symbol = document.getElementById('bt-symbol').value;
    const timeframe = parseInt(document.getElementById('bt-timeframe').value);
    const balance = parseFloat(document.getElementById('bt-balance').value) || 10000;
    const startDate = document.getElementById('bt-start').value;
    const endDate = document.getElementById('bt-end').value;
    const slippageEnabled = document.getElementById('bt-slippage-on').checked;
    const slippage = parseFloat(document.getElementById('bt-slippage-val').value) || 0;
    const commissionEnabled = document.getElementById('bt-commission-on').checked;
    const commission = parseFloat(document.getElementById('bt-commission-val').value) || 0;

    if (!strategy) { statusEl.textContent = 'Select a strategy'; statusEl.className = 'bt-status error'; return; }
    if (!symbol) { statusEl.textContent = 'Select a ticker'; statusEl.className = 'bt-status error'; return; }

    statusEl.className = 'bt-status hidden';
    btnEl.disabled = true;

    try {
      const result = await window.api.runBacktest({ strategy, symbol, timeframe, startDate, endDate });
      this._hideProgress();
      if (!result.success) { statusEl.textContent = result.error; statusEl.className = 'bt-status error'; btnEl.disabled = false; return; }

      const { trades, metrics, markers } = processSignals(result.signals, balance, { slippageEnabled, slippage, commissionEnabled, commission });
      const params = { strategy, symbol, timeframe, startDate, endDate, slippage: slippageEnabled ? slippage : 0, commission: commissionEnabled ? commission : 0 };
      this._lastBacktestData = { params, candles: result.candles, metrics, trades, markers };

      btnEl.disabled = false;
      document.getElementById('btn-save-backtest').style.display = '';
      this._showResults(result.candles, markers, trades, metrics, `${strategy} · ${symbol}`);
    } catch (err) {
      this._hideProgress();
      statusEl.textContent = err.message; statusEl.className = 'bt-status error'; btnEl.disabled = false;
    }
  }

  _showResults(candles, markers, trades, metrics, title) {
    document.getElementById('results-title').textContent = title;

    // Store for timeframe switching
    this._resultsCandles = candles;
    this._resultsMarkers = markers;
    this._resultsTrades = trades;

    // Save button
    document.getElementById('btn-save-backtest').onclick = async () => {
      if (!this._lastBacktestData) return;
      const { params, metrics: m, trades: t } = this._lastBacktestData;
      const btn = document.getElementById('btn-save-backtest');
      try {
        const r = await window.api.saveBacktest(params, m, t);
        if (r.success) {
          btn.style.background = '#22c55e'; setTimeout(() => btn.style.background = '', 600);
          this._loadSavedRuns();
        } else {
          console.error('Save failed:', r.error);
          btn.style.background = '#ef4444'; setTimeout(() => btn.style.background = '', 1000);
        }
      } catch (err) {
        console.error('Save error:', err);
        btn.style.background = '#ef4444'; setTimeout(() => btn.style.background = '', 1000);
      }
    };

    // Timeframe buttons
    document.querySelectorAll('.results-tf').forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll('.results-tf').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const tf = parseInt(btn.dataset.tf);
        this._renderResultsChart(tf);
      };
    });

    this._switchView('results');

    // Metrics
    const m = metrics;
    const grid = document.getElementById('results-metrics');
    const card = (l, v, c = '') => `<div class="metric-card"><span class="metric-label">${l}</span><span class="metric-value ${c}">${v}</span></div>`;
    grid.innerHTML = [
      card('Final Balance', `$${m.finalBalance.toFixed(2)}`, m.finalBalance >= m.initialBalance ? 'up' : 'down'),
      card('Growth', `${m.growthPct >= 0 ? '+' : ''}${m.growthPct.toFixed(2)}%`, m.growthPct >= 0 ? 'up' : 'down'),
      card('Max Drawdown', `${m.maxDrawdown.toFixed(2)}%`, 'down'),
      card('Total Trades', m.totalTrades),
      card('Win Rate', `${m.winRate.toFixed(1)}%`, m.winRate >= 50 ? 'up' : 'down'),
      card('PnL', `${m.totalPnl >= 0 ? '+' : ''}$${m.totalPnl.toFixed(2)}`, m.totalPnl >= 0 ? 'up' : 'down'),
    ].join('');

    // Set active tf button to match backtest timeframe
    const btTf = this._lastBacktestData?.params?.timeframe || 15;
    document.querySelectorAll('.results-tf').forEach((b) => {
      b.classList.toggle('active', parseInt(b.dataset.tf) === btTf);
    });

    // Chart — render at the backtest timeframe
    this._renderResultsChart(btTf);

    // Equity curve
    this._renderEquityChart(trades, metrics);

    // Trades table
    const tbody = document.getElementById('trades-tbody');
    tbody.innerHTML = trades.map((t, i) => `<tr>
      <td>${i + 1}</td><td>${t.type}</td><td>${t.lot || 1}</td><td>${t.entryPrice.toFixed(2)}</td>
      <td>${t.exitPrice.toFixed(2)}</td>
      <td class="${t.pnl >= 0 ? 'pnl-up' : 'pnl-down'}">${t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}</td>
      <td>$${t.balance.toFixed(2)}</td>
    </tr>`).join('');
  }

  _renderResultsChart(tfMinutes) {
    // Re-aggregate candles to the selected timeframe
    const candles = aggregateCandles(this._resultsCandles, tfMinutes);

    if (this._resultsChart) { this._resultsChart.destroy(); this._resultsChart = null; }
    this._resultsChart = new ChartManager('results-chart');
    this._resultsChart._fitAll = false; // scroll to end
    this._resultsChart.setData(candles);

    // Markers — sort and set
    const markers = (this._resultsMarkers || []).slice().sort((a, b) => a.time - b.time);
    this._resultsChart.setMarkers(markers);
    this._resultsChart.setTrades(this._resultsTrades || []);
  }

  _renderEquityChart(trades, metrics) {
    const container = document.getElementById('equity-chart');
    if (!container) return;

    // Clean up
    if (this._equityChart) { this._equityChart.remove(); this._equityChart = null; }
    container.innerHTML = '';

    const chart = createChart(container, {
      layout: {
        background: { color: '#0a0e17' },
        textColor: '#64748b',
        fontFamily: "'Inter', sans-serif",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.03)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.03)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.06)',
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.06)',
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: 'rgba(59, 130, 246, 0.4)', width: 1, style: 2, labelBackgroundColor: '#3b82f6' },
        horzLine: { color: 'rgba(59, 130, 246, 0.4)', width: 1, style: 2, labelBackgroundColor: '#3b82f6' },
      },
    });

    const isProfit = metrics.totalPnl >= 0;
    const lineColor = isProfit ? '#22c55e' : '#ef4444';
    const topFill = isProfit ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)';

    const areaSeries = chart.addAreaSeries({
      lineColor,
      topColor: topFill,
      bottomColor: 'transparent',
      lineWidth: 2,
      priceFormat: { type: 'custom', formatter: (p) => `$${p.toFixed(0)}` },
      crosshairMarkerRadius: 4,
      crosshairMarkerBorderColor: lineColor,
      crosshairMarkerBackgroundColor: '#0a0e17',
    });

    // Build equity data: starting balance + each trade close
    const data = [];
    if (trades.length > 0) {
      data.push({ time: trades[0].entryTime, value: metrics.initialBalance });
      for (const t of trades) {
        if (t.exitTime) data.push({ time: t.exitTime, value: t.balance });
      }
    }

    areaSeries.setData(data);
    chart.timeScale().fitContent();
    this._equityChart = chart;

    // Resize observer
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) chart.resize(e.contentRect.width, e.contentRect.height);
    });
    ro.observe(container);
    this._equityResizeObserver = ro;
  }
  // ===== CHART VIEW =====
  async showChart() {
    this._switchView('chart');
    if (!this._chartInitialized) { this._chartInitialized = true; await this._initChart(); }
  }
  async _initChart() {
    this.toolbar = new Toolbar();
    this.chartManager = new ChartManager('chart-container');
    this.toolbar.onTimeframeChange = (tf) => this._renderCandles(tf);
    this.toolbar.onSymbolChange = (s) => this._loadSymbol(s);
    this.chartManager.onCrosshairMove = (p) => this.toolbar.updateOHLC(this.chartManager.getCandleAtCrosshair(p));
    if (window.api.onLoadProgress) window.api.onLoadProgress((d) => this._setStatus(`Parsing... ${d.ticks.toLocaleString()} ticks`, 'loading'));
    this._setStatus('Loading...', 'loading');
    try {
      const syms = await window.api.listSymbols();
      if (!syms.length) { this._setStatus('No CSV files', 'error'); return; }
      this.toolbar.setSymbols(syms); await this._loadSymbol(syms[0]);
    } catch (e) { this._setStatus(e.message, 'error'); }
  }
  async _loadSymbol(sym) {
    this._setStatus(`Loading ${sym}...`, 'loading'); this.toolbar.setSymbolName(sym);
    try {
      const r = await window.api.loadCSV(sym);
      if (!r.success) { this._setStatus(r.error, 'error'); return; }
      this.candles1m = r.candles;
      this._setStatus(`${sym} · ${r.tickCount.toLocaleString()} ticks · ${r.candles.length.toLocaleString()} 1m candles`);
      this._renderCandles(this.toolbar.currentTimeframe);
    } catch (e) { this._setStatus(e.message, 'error'); }
  }
  _renderCandles(tf) {
    const c = aggregateCandles(this.candles1m, tf);
    this.chartManager.setData(c);
    const el = document.getElementById('candle-count');
    if (el) el.textContent = `${c.length.toLocaleString()} candles`;
    if (c.length > 0) this.toolbar.updateOHLC(c[c.length - 1]);
  }
  _setStatus(t, type = '') { const el = document.getElementById('status-text'); if (el) { el.textContent = t; el.className = type || ''; } }
}

document.addEventListener('DOMContentLoaded', () => { window.app = new App(); });

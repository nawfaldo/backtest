const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // CSV / Chart
  listSymbols: () => ipcRenderer.invoke('list-symbols'),
  loadCSV: (symbol) => ipcRenderer.invoke('load-csv', symbol),
  onLoadProgress: (cb) => ipcRenderer.on('load-progress', (_e, d) => cb(d)),

  // Strategies
  listStrategies: () => ipcRenderer.invoke('list-strategies'),
  loadStrategy: (name) => ipcRenderer.invoke('load-strategy', name),
  saveStrategy: (name, content) => ipcRenderer.invoke('save-strategy', name, content),
  deleteStrategy: (name) => ipcRenderer.invoke('delete-strategy', name),
  renameStrategy: (old, n) => ipcRenderer.invoke('rename-strategy', old, n),

  // Backtest
  runBacktest: (p) => ipcRenderer.invoke('run-backtest', p),
  onBacktestProgress: (cb) => ipcRenderer.on('backtest-progress', (_e, d) => cb(d)),
  saveBacktest: (p, m, t) => ipcRenderer.invoke('save-backtest', p, m, t),
  listBacktestRuns: () => ipcRenderer.invoke('list-backtest-runs'),
  getBacktestRun: (id) => ipcRenderer.invoke('get-backtest-run', id),
  deleteBacktestRun: (id) => ipcRenderer.invoke('delete-backtest-run', id),
  getBacktestCandles: (p) => ipcRenderer.invoke('get-backtest-candles', p),
});

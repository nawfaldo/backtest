export class Toolbar {
  constructor() {
    this.onTimeframeChange = null;
    this.onSymbolChange = null;
    this._symbolBtn = document.getElementById('symbol-btn');
    this._symbolName = document.getElementById('symbol-name');
    this._dropdown = document.getElementById('symbol-dropdown');
    this._symbolList = document.getElementById('symbol-list');
    this._tfButtons = document.querySelectorAll('.tf-btn');
    this._ohlcOpen = document.getElementById('ohlc-open') || null;
    this._ohlcHigh = document.getElementById('ohlc-high') || null;
    this._ohlcLow = document.getElementById('ohlc-low') || null;
    this._ohlcClose = document.getElementById('ohlc-close') || null;
    this._ohlcVol = document.getElementById('ohlc-vol') || null;
    this._currentTf = 15;
    this._currentSymbol = 'US500';
    this._dropdownOpen = false;
    this._bindEvents();
  }

  _bindEvents() {
    this._symbolBtn.addEventListener('click', () => this._toggleDropdown());
    document.addEventListener('click', (e) => {
      if (!this._symbolBtn.contains(e.target) && !this._dropdown.contains(e.target)) {
        this._closeDropdown();
      }
    });
    this._tfButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tf = parseInt(btn.dataset.tf, 10);
        this._setActiveTimeframe(tf, btn);
        if (this.onTimeframeChange) this.onTimeframeChange(tf);
      });
    });
  }

  _toggleDropdown() {
    this._dropdownOpen = !this._dropdownOpen;
    this._dropdown.classList.toggle('hidden', !this._dropdownOpen);
    this._symbolBtn.classList.toggle('open', this._dropdownOpen);
  }

  _closeDropdown() {
    this._dropdownOpen = false;
    this._dropdown.classList.add('hidden');
    this._symbolBtn.classList.remove('open');
  }

  _setActiveTimeframe(tf, activeBtn) {
    this._currentTf = tf;
    this._tfButtons.forEach((btn) => btn.classList.remove('active'));
    activeBtn.classList.add('active');
  }

  setSymbols(symbols) {
    this._symbolList.innerHTML = '';
    symbols.forEach((symbol) => {
      const btn = document.createElement('button');
      btn.className = `dropdown-item${symbol === this._currentSymbol ? ' active' : ''}`;
      btn.textContent = symbol;
      btn.addEventListener('click', () => {
        this._currentSymbol = symbol;
        this._symbolName.textContent = symbol;
        this._closeDropdown();
        this._symbolList.querySelectorAll('.dropdown-item').forEach((item) => {
          item.classList.toggle('active', item.textContent === symbol);
        });
        if (this.onSymbolChange) this.onSymbolChange(symbol);
      });
      this._symbolList.appendChild(btn);
    });
  }

  setSymbolName(symbol) {
    this._currentSymbol = symbol;
    this._symbolName.textContent = symbol;
  }

  updateOHLC(candle) {
    // Elements may not exist in the DOM — guard against null
    const set = (el, val) => { if (el) el.textContent = val; };
    const cls = (el, c) => { if (el) el.className = c; };

    if (!candle) {
      [this._ohlcOpen, this._ohlcHigh, this._ohlcLow, this._ohlcClose, this._ohlcVol].forEach((el) => {
        set(el, '—');
        cls(el, 'ohlc-value');
      });
      return;
    }
    const isUp = candle.close >= candle.open;
    const colorCls = isUp ? 'up' : 'down';
    const fmt = (v) => v.toFixed(2);
    set(this._ohlcOpen,  fmt(candle.open));
    set(this._ohlcHigh,  fmt(candle.high));
    set(this._ohlcLow,   fmt(candle.low));
    set(this._ohlcClose, fmt(candle.close));
    set(this._ohlcVol,   candle.volume ? candle.volume.toLocaleString() : '0');
    [this._ohlcOpen, this._ohlcHigh, this._ohlcLow, this._ohlcClose].forEach((el) => {
      cls(el, `ohlc-value ${colorCls}`);
    });
  }

  get currentTimeframe() { return this._currentTf; }
  get currentSymbol() { return this._currentSymbol; }
}

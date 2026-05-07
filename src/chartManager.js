import { createChart, CrosshairMode } from 'lightweight-charts';

/**
 * ChartManager — wraps TradingView Lightweight Charts with a premium dark config.
 */
export class ChartManager {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.chart = null;
    this.candleSeries = null;
    this.volumeSeries = null;
    this.onCrosshairMove = null;
    this._resizeObserver = null;
    this._tradeLines = [];
    this._fitAll = true; // default fitContent, set false for results

    this._init();
  }

  _init() {
    this.chart = createChart(this.container, {
      layout: {
        background: { color: '#0a0e17' },
        textColor: '#64748b',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.03)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.03)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(59, 130, 246, 0.4)',
          width: 1,
          style: 2,
          labelBackgroundColor: '#3b82f6',
        },
        horzLine: {
          color: 'rgba(59, 130, 246, 0.4)',
          width: 1,
          style: 2,
          labelBackgroundColor: '#3b82f6',
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.06)',
        scaleMargins: { top: 0.1, bottom: 0.25 },
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.06)',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 12,
        barSpacing: 8,
        minBarSpacing: 2,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    // Candlestick series
    this.candleSeries = this.chart.addCandlestickSeries({
      upColor: 'transparent',
      downColor: '#d1d5db',
      borderUpColor: '#d1d5db',
      borderDownColor: '#d1d5db',
      wickUpColor: '#d1d5db',
      wickDownColor: '#d1d5db',
    });

    // Volume histogram series
    this.volumeSeries = this.chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });

    this.volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.85, bottom: 0 },
    });

    // Crosshair move subscription
    this.chart.subscribeCrosshairMove((param) => {
      if (this.onCrosshairMove) this.onCrosshairMove(param);
    });

    // Responsive resize
    this._resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        this.chart.resize(width, height);
      }
    });
    this._resizeObserver.observe(this.container);
  }

  /**
   * Set candle data on the chart.
   */
  setData(candles) {
    if (!candles || candles.length === 0) return;

    this.candleSeries.setData(candles);

    const volumeData = candles.map((c) => ({
      time: c.time,
      value: c.volume,
      color: c.close >= c.open
        ? 'rgba(209, 213, 219, 0.15)'
        : 'rgba(209, 213, 219, 0.25)',
    }));
    this.volumeSeries.setData(volumeData);

    if (this._fitAll) {
      this.chart.timeScale().fitContent();
    } else {
      // Scroll to show last ~80 candles (like opening at the end)
      const visible = Math.min(80, candles.length);
      this.chart.timeScale().setVisibleLogicalRange({
        from: candles.length - visible,
        to: candles.length + 10,
      });
    }
  }

  getCandleAtCrosshair(param) {
    if (!param || !param.seriesData) return null;
    return param.seriesData.get(this.candleSeries) || null;
  }

  /**
   * Set trade markers — MT5 style: small arrows at price, no text.
   */
  setMarkers(markers) {
    if (!markers || markers.length === 0 || !this.candleSeries) return;
    // MT5 style: small arrows at the exact price level, with PnL text
    const mt5Markers = markers.map((m) => ({
      ...m,
      position: 'inBar',
      size: 1,
    }));
    this.candleSeries.setMarkers(mt5Markers);
  }

  /**
   * Draw MT5-style trade lines: dashed line from entry to exit connecting at price levels.
   * Blue dashed for buy trades, red dashed for sell trades.
   */
  setTrades(trades) {
    if (!trades || trades.length === 0) return;

    // Clean up old lines
    if (this._tradeLines.length > 0) {
      this._tradeLines.forEach((s) => {
        try { this.chart.removeSeries(s); } catch (e) { /* */ }
      });
      this._tradeLines = [];
    }

    for (const t of trades) {
      if (!t.exitTime) continue;

      const isBuy = t.type === 'long';
      const color = isBuy ? 'rgba(59, 130, 246, 0.6)' : 'rgba(239, 68, 68, 0.6)';

      // Single dashed line from entry arrow to exit arrow
      const line = this.chart.addLineSeries({
        color,
        lineWidth: 1,
        lineStyle: 2, // dashed
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      line.setData([
        { time: t.entryTime, value: t.entryPrice },
        { time: t.exitTime, value: t.exitPrice },
      ]);
      this._tradeLines.push(line);
    }
  }

  destroy() {
    if (this._tradeLines.length > 0) {
      this._tradeLines.forEach((s) => {
        try { this.chart.removeSeries(s); } catch (e) { /* */ }
      });
      this._tradeLines = [];
    }
    if (this._resizeObserver) this._resizeObserver.disconnect();
    if (this.chart) this.chart.remove();
  }
}

# Simple MA Crossover Strategy with lot size
# Golden cross = buy, Death cross = sell

def run(candles):
    signals = []
    short_period = 10
    long_period = 30
    lot = 1  # lot size: 1 = $1/point, 0.1 = $0.10/point, 0.01 = $0.01/point

    if len(candles) < long_period + 1:
        return signals

    position = None  # None, 'long', 'short'

    for i in range(long_period, len(candles)):
        short_ma = sum(c["close"] for c in candles[i - short_period : i]) / short_period
        long_ma = sum(c["close"] for c in candles[i - long_period : i]) / long_period
        prev_short = (
            sum(c["close"] for c in candles[i - short_period - 1 : i - 1])
            / short_period
        )
        prev_long = (
            sum(c["close"] for c in candles[i - long_period - 1 : i - 1]) / long_period
        )

        # Golden cross -> buy
        if prev_short <= prev_long and short_ma > long_ma and position != "long":
            signals.append(
                {"time": candles[i]["time"], "action": "buy", "price": candles[i]["close"], "lot": lot}
            )
            position = "long"

        # Death cross -> sell
        elif prev_short >= prev_long and short_ma < long_ma and position != "short":
            signals.append(
                {"time": candles[i]["time"], "action": "sell", "price": candles[i]["close"], "lot": lot}
            )
            position = "short"

    return signals

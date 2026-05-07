"""
Strategy runner — called by the Electron app.
Loads a strategy .py file, reads candle JSON from stdin, runs the strategy, outputs signals.
"""
import json
import sys
import importlib.util


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No strategy file specified"}))
        sys.exit(1)

    strategy_path = sys.argv[1]

    try:
        spec = importlib.util.spec_from_file_location("strategy", strategy_path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        if not hasattr(mod, "run"):
            print(json.dumps({"error": "Strategy must define a run(candles) function"}))
            sys.exit(1)

        input_data = sys.stdin.read()
        data = json.loads(input_data)
        signals = mod.run(data["candles"])
        print(json.dumps({"signals": signals}))

    except Exception as e:
        print(json.dumps({"error": str(e)}))
        sys.exit(1)


if __name__ == "__main__":
    main()

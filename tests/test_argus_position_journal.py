import importlib.util
import json
import sys
import types
import unittest
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
_ENGINE_PATH = ROOT / "python_engines" / "argus_mt5_bridge.py"
_ENGINE_SPEC = importlib.util.spec_from_file_location("argus_mt5_bridge", _ENGINE_PATH)
if _ENGINE_SPEC is None or _ENGINE_SPEC.loader is None:
    raise RuntimeError(f"Unable to load engine module from {_ENGINE_PATH}")
engine: Any = importlib.util.module_from_spec(_ENGINE_SPEC)
sys.modules["argus_mt5_bridge"] = engine
_ENGINE_SPEC.loader.exec_module(engine)


class ArgusPositionJournalTests(unittest.TestCase):
    """Verify full open/close lifecycle tracking across Simulation, Alpaca, and MT5."""

    def test_local_simulation_open_and_close_records_full_lifecycle(self):
        state = {
            "balance_usd": 10000.0,
            "weekly_net_profit_usd": 0.0,
            "wins": 0,
            "losses": 0,
            "active_positions": [],
            "ledger": [],
            "cooldown_until_by_symbol": {},
        }

        ok, _ = engine.execute_trade_entry(
            state,
            {
                "symbol": "BTC/USD",
                "signal": "BUY",
                "midPrice": 90000.0,
                "imbalancePct": 14.0,
                "cvdDelta": 120.0,
            },
            force_side="BUY",
            manual_override=True,
        )
        self.assertTrue(ok)
        self.assertEqual(len(state["active_positions"]), 1)
        pos = state["active_positions"][0]
        self.assertTrue(pos["opened_at"].endswith("Z"))
        self.assertEqual(pos["entry_price"], 90000.0)

        open_entry = state["ledger"][0]
        self.assertEqual(open_entry["record_type"], "OPEN")
        self.assertEqual(open_entry["side"], "BUY")
        self.assertEqual(open_entry["opened_at"], pos["opened_at"])
        self.assertEqual(open_entry["entry_price"], 90000.0)

        # Backdate opened_epoch by 1 hour to simulate a completed hold before trailing exit
        pos["opened_epoch"] -= 3600.0
        engine.evaluate_and_update_positions(
            state,
            "BTC/USD",
            92700.0,
            "NEUTRAL",
            min_hold_seconds=0,
        )
        self.assertEqual(len(state["active_positions"]), 1)
        self.assertTrue(state["active_positions"][0]["trailing_armed"])

        # Pullback to +2.80% hits the raised trailing stop (92556.0)
        engine.evaluate_and_update_positions(
            state,
            "BTC/USD",
            92520.0,
            "NEUTRAL",
            min_hold_seconds=0,
        )

        self.assertEqual(len(state["active_positions"]), 0)
        self.assertEqual(state["wins"], 1)
        closed_entry = state["ledger"][0]
        self.assertEqual(closed_entry["record_type"], "CLOSED_POSITION")
        self.assertEqual(closed_entry["side"], "BUY")
        self.assertEqual(closed_entry["entry_price"], 90000.0)
        self.assertEqual(closed_entry["exit_price"], 92520.0)
        self.assertEqual(closed_entry["pl_usd"], 56.0)
        self.assertEqual(closed_entry["pl_pct"], 2.8)
        self.assertEqual(closed_entry["opened_at"], pos["opened_at"])
        self.assertTrue(closed_entry["closed_at"].endswith("Z"))
        self.assertGreaterEqual(closed_entry["hold_seconds"], 3599)
        self.assertTrue(closed_entry["close_reason"])

    def test_local_simulation_losing_short_records_exact_loss(self):
        state = {
            "balance_usd": 10000.0,
            "weekly_net_profit_usd": 0.0,
            "wins": 0,
            "losses": 0,
            "active_positions": [],
            "ledger": [],
            "cooldown_until_by_symbol": {},
        }

        ok, _ = engine.execute_trade_entry(
            state,
            {
                "symbol": "ETH/USD",
                "signal": "SELL",
                "midPrice": 2000.0,
                "imbalancePct": -16.0,
                "cvdDelta": -80.0,
            },
            force_side="SELL",
            manual_override=True,
        )
        self.assertTrue(ok)
        pos = state["active_positions"][0]
        pos["opened_epoch"] -= 600.0

        # Price moves +1.5% against short position, triggering stop-loss
        engine.evaluate_and_update_positions(
            state,
            "ETH/USD",
            2030.0,
            "NEUTRAL",
            min_hold_seconds=0,
        )

        self.assertEqual(len(state["active_positions"]), 0)
        self.assertEqual(state["losses"], 1)
        closed_entry = state["ledger"][0]
        self.assertEqual(closed_entry["record_type"], "CLOSED_POSITION")
        self.assertEqual(closed_entry["side"], "SELL")
        self.assertEqual(closed_entry["entry_price"], 2000.0)
        self.assertEqual(closed_entry["exit_price"], 2030.0)
        self.assertEqual(closed_entry["pl_usd"], -30.0)
        self.assertEqual(closed_entry["pl_pct"], -1.5)
        self.assertEqual(closed_entry["opened_at"], pos["opened_at"])

    def test_alpaca_fifo_ledger_pairs_pre_baseline_open_with_post_baseline_close(self):
        buy_ts = "2026-10-28T17:20:00Z"
        sell_ts = "2026-10-28T17:22:00Z"
        rows = [
            {
                "client_order_id": "ARGUS-PAPER-TEST-buy-1",
                "broker": "ALPACA",
                "account_mode": "PAPER",
                "owner": "ARGUS_COMMAND",
                "symbol": "BTC/USD",
                "side": "buy",
                "state": "FILLED",
                "broker_status": "filled",
                "filled_qty": "0.1",
                "filled_avg_price": "90000.00",
                "created_at": buy_ts,
                "broker_order_json": json.dumps({"filled_at": buy_ts}),
            },
            {
                "client_order_id": "ARGUS-PAPER-TEST-sell-1",
                "broker": "ALPACA",
                "account_mode": "PAPER",
                "owner": "ARGUS_COMMAND",
                "symbol": "BTC/USD",
                "side": "sell",
                "state": "FILLED",
                "broker_status": "filled",
                "filled_qty": "0.1",
                "filled_avg_price": "91000.00",
                "created_at": sell_ts,
                "broker_order_json": json.dumps({"filled_at": sell_ts}),
            },
        ]

        with mock.patch.object(
            engine,
            "load_alpaca_runtime_meta",
            return_value={"globalBaselineAt": "2026-10-28T17:21:00Z"},
        ):
            ledger = engine.format_argus_execution_ledger(
                rows, respect_baseline=True, account_mode="PAPER"
            )

        # Buy before baseline is hidden, while post-baseline sell still inherits true FIFO entry & open time
        self.assertEqual(len(ledger), 1)
        closed = ledger[0]
        self.assertEqual(closed["record_type"], "CLOSED_POSITION")
        self.assertEqual(closed["side"], "BUY")
        self.assertEqual(closed["opened_at"], buy_ts)
        self.assertEqual(closed["closed_at"], sell_ts)
        self.assertEqual(float(closed["entry_price"]), 90000.0)
        self.assertEqual(float(closed["exit_price"]), 91000.0)
        self.assertEqual(closed["pl_usd"], 79.98)
        self.assertEqual(closed["pl_pct"], 0.89)
        self.assertEqual(closed["hold_seconds"], 120)

    def test_mt5_deal_pairing_attaches_true_entry_price_and_open_time(self):
        open_ts = 1700000000
        close_ts = 1700001800
        deals = [
            types.SimpleNamespace(
                magic=202604,
                position_id=777001,
                comment="ARGUS_QUANT",
                entry=0,
                type=0,  # BUY open
                symbol="EURUSD+",
                price=1.1000,
                volume=0.50,
                time=open_ts,
                profit=0.0,
                commission=-2.50,
                swap=0.0,
                fee=0.0,
                ticket=90001,
            ),
            types.SimpleNamespace(
                magic=202604,
                position_id=777001,
                comment="TP hit",
                entry=1,
                type=1,  # SELL close
                symbol="EURUSD+",
                price=1.1110,
                volume=0.50,
                time=close_ts,
                profit=125.00,
                commission=-2.50,
                swap=0.0,
                fee=0.0,
                ticket=90002,
            ),
        ]

        now_dt = datetime.fromtimestamp(close_ts + 60, timezone.utc)
        (
            ledger,
            daily_realized,
            daily_wins,
            daily_losses,
            weekly_realized,
            weekly_wins,
            weekly_losses,
            monthly_realized,
            monthly_wins,
            monthly_losses,
        ) = engine.build_mt5_ledger_from_deals(
            deals,
            magic_set={202604},
            broker_upper="ROBOFOREX_MT5",
            account_mode="PAPER",
            ccy_sym="€",
            acct_currency="EUR",
            now_dt=now_dt,
        )

        self.assertEqual(daily_realized, 120.0)
        self.assertEqual(daily_wins, 1)
        self.assertEqual(daily_losses, 0)
        self.assertEqual(weekly_realized, 120.0)
        self.assertEqual(monthly_realized, 120.0)
        self.assertEqual(len(ledger), 2)

        closed = ledger[0]
        self.assertEqual(closed["record_type"], "CLOSED_POSITION")
        self.assertEqual(closed["position_id"], "MT5-777001")
        self.assertEqual(closed["side"], "BUY")
        self.assertEqual(closed["entry_price"], 1.1000)
        self.assertEqual(closed["exit_price"], 1.1110)
        self.assertEqual(closed["gross_pnl"], 125.0)
        self.assertEqual(closed["commission"], -5.0)
        self.assertEqual(closed["swap"], 0.0)
        self.assertEqual(closed["net_pnl"], 120.0)
        self.assertEqual(closed["pl_usd"], 120.0)
        self.assertEqual(closed["pl_pct"], 1.0)
        self.assertEqual(closed["hold_seconds"], 1800)
        self.assertEqual(
            closed["opened_at"],
            datetime.fromtimestamp(open_ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        )
        self.assertEqual(
            closed["closed_at"],
            datetime.fromtimestamp(close_ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        )
        self.assertEqual(closed["close_reason"], "TP hit")


if __name__ == "__main__":
    unittest.main()

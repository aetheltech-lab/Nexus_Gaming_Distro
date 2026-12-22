import importlib.util
import json
import os
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal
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


class ArgusAccountingGoldenDatasetTests(unittest.TestCase):
    """Regression tests based on the seven completed October 28 Paper round trips."""

    @classmethod
    def setUpClass(cls):
        cls.orders = []
        cls.fills = []
        cls.fees = []
        trades = [
            # symbol, side, qty, price, time, tag
            ("ADA/USD", "buy", "58.327743591", "0.20165", "17:24:48.526485", "ada-b"),
            ("LINK/USD", "buy", "1.023908257", "11.502", "17:25:04.114259", "link-b"),
            ("BTC/USD", "buy", "0.000146118", "80499.98", "17:25:30.156881", "btc1-b"),
            ("BTC/USD", "sell", "0.000145796", "80545.99", "17:26:58.800795", "btc1-s"),
            ("ETH/USD", "buy", "0.005041743", "2334.7", "17:27:14.651340", "eth1-b"),
            ("LINK/USD", "sell", "1.021655658", "11.63", "18:48:10.293875", "link-s"),
            ("ADA/USD", "sell", "58.199422555", "0.2035", "18:48:21.642010", "ada-s"),
            ("ETH/USD", "sell", "0.005030651", "2351.079", "18:48:36.662495", "eth1-s"),
            ("BTC/USD", "buy", "0.000145210", "80987.99", "18:48:52.863216", "btc2-b"),
            ("ETH/USD", "buy", "0.004995416", "2355.3", "18:49:08.360257", "eth2-b"),
            ("SOL/USD", "buy", "0.115227285", "102.19", "18:49:38.312087", "sol-b"),
            ("BTC/USD", "sell", "0.000144890", "80989.44887", "18:50:07.171924", "btc2-s"),
            ("SOL/USD", "sell", "0.114973784", "102.231", "18:51:08.231356", "sol-s"),
            ("ETH/USD", "sell", "0.004984426", "2353.62", "18:51:22.460029", "eth2-s"),
        ]
        for index, (symbol, side, qty, price, time_part, tag) in enumerate(trades, 1):
            broker_id = f"broker-{tag}"
            client_id = f"ARGUS-PAPER-TEST-AUTO-{tag}"
            timestamp = f"2026-10-28T{time_part}Z"
            cls.orders.append({
                "client_order_id": client_id,
                "broker_order_id": broker_id,
                "broker": "ALPACA",
                "account_mode": "PAPER",
                "symbol": symbol,
                "side": side,
                "state": "FILLED",
                "broker_status": "filled",
                "filled_qty": qty,
                "filled_avg_price": price,
                "owner": "ARGUS_COMMAND",
                "source": "ARGUS_COMMAND",
                "created_at": timestamp,
            })
            cls.fills.append({
                "id": f"fill-{tag}",
                "activity_type": "FILL",
                "order_id": broker_id,
                "symbol": symbol,
                "side": side,
                "qty": qty,
                "price": price,
                "transaction_time": timestamp,
            })

        # BUY-side crypto CFEE quantities are taken from the broker output.
        base_fees = [
            ("ADAUSD", "-0.128321036", "0.2016", "fee-ada"),
            ("LINKUSD", "-0.002252599", "11.5", "fee-link"),
            ("BTCUSD", "-0.000000322", "80499.98", "fee-btc1"),
            ("BTCUSD", "-0.000000320", "80987.99", "fee-btc2"),
            ("ETHUSD", "-0.000011092", "2334.7", "fee-eth1"),
            ("ETHUSD", "-0.000010990", "2355.3", "fee-eth2"),
            ("SOLUSD", "-0.000253501", "102.19", "fee-sol"),
            # Extra imported/manual BTC fee is intentionally not assigned to Autopilot.
            ("BTCUSD", "-0.000000322", "80614.69", "fee-btc-external"),
        ]
        for symbol, qty, price, fee_id in base_fees:
            cls.fees.append({
                "id": fee_id,
                "activity_type": "CFEE",
                "symbol": symbol,
                "qty": qty,
                "price": price,
                "net_amount": "0",
                "date": "2026-10-28",
                "description": "Coin Pair Transaction Fee (Non USD)",
            })

        # Eight shared-account USD-denominated CFEE activities. There is no
        # order ID in these records, so the report must not allocate them.
        for index in range(8):
            cls.fees.append({
                "id": f"fee-usd-{index}",
                "activity_type": "CFEE",
                "symbol": None,
                "qty": None,
                "price": None,
                "net_amount": "-0.03",
                "date": "2026-10-28",
                "description": "Coin Pair Transaction Fee (USD)",
            })

    def report(self, orders=None, fills=None, fees=None):
        return engine.compute_argus_broker_pnl_report(
            self.orders if orders is None else orders,
            self.fills if fills is None else fills,
            self.fees if fees is None else fees,
            account_mode="PAPER",
            as_of=datetime(2026, 10, 29, 12, 0, tzinfo=timezone.utc),
            lookback_days=7,
        )

    def test_golden_round_trips_reconcile_to_broker_fills(self):
        report = self.report()
        self.assertEqual(report["autopilotOrderCount"], 14)
        self.assertEqual(report["ordersWithBrokerFills"], 14)
        self.assertEqual(report["brokerFillCount"], 14)
        self.assertEqual(report["missingFillOrderClientIds"], [])
        self.assertEqual(report["ledgerFillQuantityMismatches"], [])
        self.assertEqual(report["warnings"], [])

    def test_golden_fill_cash_flows_are_reproducible(self):
        report = self.report()
        self.assertEqual(report["grossBuyCostUsd"], "82.37328131")
        self.assertEqual(report["grossSellProceedsUsd"], "82.51606975")
        self.assertEqual(report["cashFlowPnlBeforeSeparateUsdFeesUsd"], "0.14278844")
        self.assertEqual(report["grossPriceMovementPnlUsd"], "0.32409743")
        self.assertEqual(report["cashFlowFormulaVarianceUsd"], "0.00000000")
        self.assertEqual(report["inferredBuyBaseFeeValueUsd"], "0.18130899")

    def test_base_asset_fees_match_all_seven_autopilot_buys(self):
        report = self.report()
        self.assertEqual(report["buyFeeMatchCount"], 7)
        self.assertEqual(report["buyFeeExpectedCount"], 7)
        self.assertEqual(report["unassignedBaseFeeActivityCount"], 1)
        self.assertEqual(report["accountingStatus"], "PROVISIONAL_SELL_FEE_ATTRIBUTION_UNRESOLVED")
        self.assertIsNone(report["netRealizedPnlUsd"])

    def test_shared_account_usd_fees_are_reported_not_allocated(self):
        report = self.report()

        self.assertEqual(report["unattributedUsdCfeeActivityCount"], 8)
        self.assertEqual(
            report["unattributedUsdCfeeTotalUsd"],
            "-0.24000000",
        )
        self.assertEqual(
            report["netPnlStatus"],
            "UNVERIFIED_USD_SELL_FEE_ATTRIBUTION",
        )
        self.assertEqual(
            report["feeActivityDateWindow"],
            {
                "fromDate": "2026-10-27",
                "throughDate": "2026-10-31",
            },
        )
        self.assertEqual(
            report["unattributedUsdCfeeDateSummary"],
            [{
                "date": "2026-10-28",
                "count": 8,
                "netAmountUsd": "-0.24000000",
            }],
        )
        self.assertEqual(
            len(report["unattributedUsdCfeeDetails"]),
            8,
        )
        self.assertTrue(
            all(
                item["orderId"] is None
                for item in report["unattributedUsdCfeeDetails"]
            )
        )
        self.assertFalse(report["unattributedUsdCfeeDetailsTruncated"])

    def test_missing_fill_is_incomplete_not_silently_profitable(self):
        missing_order = "broker-eth2-s"
        report = self.report(
            fills=[fill for fill in self.fills if fill["order_id"] != missing_order]
        )
        self.assertTrue(any("eth2-s" in item for item in report["missingFillOrderClientIds"]))
        self.assertEqual(report["accountingStatus"], "INCOMPLETE_REVIEW_REQUIRED")
        self.assertIsNone(report["netRealizedPnlUsd"])

    def test_manual_or_imported_orders_are_not_counted_as_autopilot(self):
        extra_order = dict(self.orders[0])
        extra_order.update({
            "client_order_id": "ARGUS-PAPER-TEST-manual-123",
            "broker_order_id": "manual-order",
        })
        extra_fill = dict(self.fills[0])
        extra_fill.update({"order_id": "manual-order", "id": "manual-fill"})
        report = self.report(
            orders=self.orders + [extra_order],
            fills=self.fills + [extra_fill],
        )
        self.assertEqual(report["autopilotOrderCount"], 14)
        self.assertEqual(report["brokerFillCount"], 14)


class ArgusPositionAndExitRegressionTests(unittest.TestCase):
    def setUp(self):
        self.original_reader = engine._argus_auto_order_rows
        now = datetime.now(timezone.utc).isoformat()
        self.rows = [
            {
                "client_order_id": "ARGUS-PAPER-TEST-AUTO-buy1",
                "broker_order_id": "b1",
                "symbol": "BTC/USD",
                "side": "buy",
                "state": "FILLED",
                "filled_qty": "1.000000000",
                "filled_avg_price": "100",
                "created_at": now,
            },
            {
                "client_order_id": "ARGUS-PAPER-TEST-AUTO-sell1",
                "broker_order_id": "s1",
                "symbol": "BTC/USD",
                "side": "sell",
                "state": "FILLED",
                "filled_qty": "0.997800000",
                "filled_avg_price": "100.1",
                "created_at": now,
            },
            {
                "client_order_id": "ARGUS-PAPER-TEST-AUTO-buy2",
                "broker_order_id": "b2",
                "symbol": "BTC/USD",
                "side": "buy",
                "state": "FILLED",
                "filled_qty": "1.000000000",
                "filled_avg_price": "101",
                "created_at": now,
            },
            {
                "client_order_id": "ARGUS-PAPER-TEST-AUTO-sell2",
                "broker_order_id": "s2",
                "symbol": "BTC/USD",
                "side": "sell",
                "state": "FILLED",
                "filled_qty": "0.997800000",
                "filled_avg_price": "101.1",
                "created_at": now,
            },
        ]
        engine._argus_auto_order_rows = lambda: list(self.rows)

    def tearDown(self):
        engine._argus_auto_order_rows = self.original_reader

    def test_fee_residuals_scale_with_trade_size_not_fixed_dollar_cutoff(self):
        positions, pending, rows, entries, adjustments = engine._argus_auto_position_state()
        self.assertEqual(positions, [])
        self.assertEqual(len(adjustments), 2)
        self.assertAlmostEqual(float(adjustments[0]["estimatedValueUsd"]), 0.22, places=8)
        self.assertEqual(adjustments[0]["status"], "PROVISIONAL_BUY_FEE_ADJUSTMENT")

    def test_residual_above_fee_tolerance_remains_a_position(self):
        self.rows = self.rows[:2]
        self.rows[1]["filled_qty"] = "0.990000000"
        positions, _, _, _, adjustments = engine._argus_auto_position_state()
        self.assertEqual(len(positions), 1)
        self.assertAlmostEqual(float(positions[0]["quantity"]), 0.01, places=10)
        self.assertEqual(adjustments, [])

    def test_profitable_reversal_uses_executable_bid_and_cost_buffer(self):
        # 5s L2 SELL flickers are strictly banned from exiting winning positions in ARGUS_QUANT_V3
        self.assertIsNone(
            engine._argus_auto_exit_reason("100", "100.40", "SELL", hold_seconds=120)
        )
        self.assertIsNone(
            engine._argus_auto_exit_reason(
                "100",
                "100.85",
                "SELL",
                hold_seconds=180,
                imbalance_pct=-25.0,
            )
        )
        # Hardened Guillotine Stop-Loss (-1.15% after 60s hold; -0.80% noise holds)
        self.assertIsNone(
            engine._argus_auto_exit_reason("100", "99.20", "WAIT", hold_seconds=120)
        )
        self.assertEqual(
            engine._argus_auto_exit_reason("100", "98.84", "WAIT", hold_seconds=120),
            "STOP_LOSS",
        )
        # Dynamic Take-Profit: +3.20% Alpaca Crypto, +2.50% Alpaca Equities, +2.60% RoboForex MT5
        self.assertEqual(
            engine._argus_auto_exit_reason("100", "103.22", "WAIT", hold_seconds=20, symbol="BTC/USD", broker="ALPACA"),
            "TAKE_PROFIT",
        )
        self.assertEqual(
            engine._argus_auto_exit_reason("100", "102.52", "WAIT", hold_seconds=20, symbol="NVDA", broker="ALPACA"),
            "TAKE_PROFIT",
        )

    def test_avax_spread_and_fee_microstructure_never_stops_out_at_10_seconds(self):
        # Exact AVAX/USD scenario: raw fill 8.575, executable bid 8.550 (-0.29% spread)
        # 10 seconds after entry must HOLD rather than churn out on a tight stop.
        self.assertIsNone(
            engine._argus_auto_exit_reason(
                "8.575",
                "8.550",
                "WAIT",
                peak_bid="8.552",
                hold_seconds=10,
            )
        )
        # Even a -1.25% dip inside the 60s microstructure hold window is shielded,
        # while a genuine -1.90% flash crash triggers EMERGENCY_STOP_LOSS (-1.85%) immediately.
        self.assertIsNone(
            engine._argus_auto_exit_reason("100", "98.75", "WAIT", hold_seconds=15)
        )
        self.assertEqual(
            engine._argus_auto_exit_reason("100", "98.10", "WAIT", hold_seconds=15),
            "EMERGENCY_STOP_LOSS",
        )

    def test_trailing_profit_lock_banks_gains_before_round_trip_fade(self):
        # 1. Alpaca Crypto Peak Ratchet: arms at +1.20% gross, 0.30% pullback limit
        self.assertIsNone(
            engine._argus_auto_exit_reason(
                "100",
                "101.02",
                "WAIT",
                peak_bid="101.25",
                hold_seconds=90,
                symbol="BTC/USD",
                broker="ALPACA",
            )
        )
        self.assertEqual(
            engine._argus_auto_exit_reason(
                "100",
                "100.90",
                "WAIT",
                peak_bid="101.25",
                hold_seconds=90,
                symbol="BTC/USD",
                broker="ALPACA",
            ),
            "PEAK_RATCHET_PROFIT_LOCK",
        )
        # 2. Alpaca Equities Peak Ratchet: arms at +0.75% gross, 0.30% pullback limit
        self.assertEqual(
            engine._argus_auto_exit_reason(
                "100",
                "100.48",
                "WAIT",
                peak_bid="100.80",
                hold_seconds=90,
                symbol="NVDA",
                broker="ALPACA",
            ),
            "PEAK_RATCHET_PROFIT_LOCK",
        )
        # 3. RoboForex MT5 Bi-Directional Long & Short Peak Ratchet (+0.75% arm / 0.22% pullback)
        self.assertEqual(
            engine._argus_auto_exit_reason(
                "1.0000",
                "1.0056",
                "WAIT",
                peak_bid="1.0080",
                hold_seconds=90,
                symbol="EUR/USD",
                broker="ROBOFOREX_MT5",
                side="BUY",
            ),
            "PEAK_RATCHET_PROFIT_LOCK",
        )
        self.assertEqual(
            engine._argus_auto_exit_reason(
                "2700.00",
                "2684.50",
                "WAIT",
                peak_bid="2678.00",
                hold_seconds=90,
                symbol="XAU/USD",
                broker="ROBOFOREX_MT5",
                side="SELL",
            ),
            "PEAK_RATCHET_PROFIT_LOCK",
        )
        self.assertEqual(
            engine._argus_auto_exit_reason(
                "2700.00",
                "2629.50",
                "WAIT",
                hold_seconds=90,
                symbol="XAU/USD",
                broker="ROBOFOREX_MT5",
                side="SELL",
            ),
            "TAKE_PROFIT",
        )

    def test_v3_bans_hair_trigger_stops_and_switches_day_night_shifts(self):
        # Hair-trigger 3-minute -0.45% TREND_INVALIDATION_STOP and 30m stale scratch are removed
        self.assertIsNone(
            engine._argus_auto_exit_reason(
                "100",
                "99.50",
                "SELL",
                hold_seconds=240,
                imbalance_pct=-22.0,
                regime_bearish=True,
                btc_bearish=True,
            )
        )
        self.assertIsNone(
            engine._argus_auto_exit_reason(
                "100",
                "100.60",
                "WAIT",
                hold_seconds=2400,
                imbalance_pct=-10.0,
            )
        )

        # Opening-Bell Shield: Wed Oct 28, 2026 09:35 EDT (13:35 UTC) blocks Equity entries
        bell_utc = datetime(2026, 10, 28, 13, 35, tzinfo=timezone.utc)
        bell_alpaca = engine.get_trading_shift_profile("ALPACA", now_utc=bell_utc)
        self.assertEqual(bell_alpaca["shift"], "OPENING_BELL_SHIELD")
        self.assertTrue(bell_alpaca["usMarketOpen"])
        self.assertFalse(bell_alpaca["equityEntriesOpen"])
        self.assertNotIn("NVDA", bell_alpaca["scanBasket"])

        # Day Shift: Wed Oct 28, 2026 10:30 EDT (14:30 UTC) sweeps Equities + Crypto (+ Forex/Gold on MT5)
        day_utc = datetime(2026, 10, 28, 14, 30, tzinfo=timezone.utc)
        day_alpaca = engine.get_trading_shift_profile("ALPACA", now_utc=day_utc)
        day_mt5 = engine.get_trading_shift_profile("ROBOFOREX_MT5", now_utc=day_utc)
        self.assertEqual(day_alpaca["shift"], "DAY_SHIFT")
        self.assertIn("NVDA", day_alpaca["scanBasket"])
        self.assertNotIn("XAU/USD", day_alpaca["scanBasket"])
        self.assertIn("NVDA", day_mt5["scanBasket"])
        self.assertIn("XAU/USD", day_mt5["scanBasket"])

        # Night Shift: Wed Oct 28, 2026 21:00 EDT (Thu 01:00 UTC) -> 100% Crypto on Alpaca, Crypto+FX/Gold on MT5
        night_utc = datetime(2026, 10, 29, 1, 0, tzinfo=timezone.utc)
        night_alpaca = engine.get_trading_shift_profile("ALPACA", now_utc=night_utc)
        night_mt5 = engine.get_trading_shift_profile("ROBOFOREX_MT5", now_utc=night_utc)
        self.assertEqual(night_alpaca["shift"], "NIGHT_SHIFT")
        self.assertEqual(set(night_alpaca["scanBasket"]), set(engine.CRYPTO_24_7_BASKET))
        self.assertIn("EUR/USD", night_mt5["scanBasket"])

        # Weekend Shift: Sat Oct 31, 2026 14:00 EDT (18:00 UTC) -> 100% 24/7 Crypto across both brokers
        wknd_utc = datetime(2026, 10, 31, 18, 0, tzinfo=timezone.utc)
        wknd_mt5 = engine.get_trading_shift_profile("ROBOFOREX_MT5", now_utc=wknd_utc)
        self.assertEqual(wknd_mt5["shift"], "WEEKEND_SHIFT")
        self.assertEqual(set(wknd_mt5["scanBasket"]), set(engine.CRYPTO_24_7_BASKET))

    def test_v3_btc_macro_leader_shield_and_portfolio_spacing(self):
        bearish, reason = engine._argus_auto_btc_macro_is_bearish(
            {"BTC/USD": {"signal": "SELL", "imbalancePct": -22.0}}
        )
        self.assertTrue(bearish)
        self.assertIn("BTC/USD", reason)

        calm, _ = engine._argus_auto_btc_macro_is_bearish(
            {
                "BTC/USD": {
                    "signal": "WAIT",
                    "imbalancePct": 8.0,
                    "quantRegime": {"bearishTrend": False, "roc3Pct": 0.09},
                }
            }
        )
        self.assertFalse(calm)

        now_utc = datetime(2026, 10, 30, 16, 30, 0, tzinfo=timezone.utc)
        recent_buy_rows = [
            {
                "symbol": "BTC/USD",
                "side": "buy",
                "filled_qty": "0.0063",
                "created_at": (now_utc - timedelta(seconds=35)).isoformat(),
            }
        ]
        rem_sec = engine._argus_auto_portfolio_entry_spacing_remaining(
            recent_buy_rows, now_utc=now_utc
        )
        self.assertTrue(50 <= rem_sec <= 55)
        self.assertEqual(
            engine._argus_auto_portfolio_entry_spacing_remaining(
                recent_buy_rows, now_utc=now_utc + timedelta(seconds=70)
            ),
            0,
        )

    def test_symbol_anti_churn_cooldown_enforces_win_and_loss_timers(self):
        now_utc = datetime(2026, 10, 30, 12, 30, 0, tzinfo=timezone.utc)
        loss_rows = [
            {
                "symbol": "AVAX/USD",
                "side": "buy",
                "state": "FILLED",
                "filled_qty": "57.0",
                "filled_avg_price": "8.58",
                "created_at": (now_utc - timedelta(minutes=6)).isoformat(),
            },
            {
                "symbol": "AVAX/USD",
                "side": "sell",
                "state": "FILLED",
                "filled_qty": "56.88",
                "filled_avg_price": "8.45",
                "created_at": (now_utc - timedelta(minutes=5)).isoformat(),
            },
        ]
        rem_loss, reason_loss = engine._argus_auto_symbol_cooldown_remaining(
            loss_rows, "AVAX/USD", now_utc=now_utc
        )
        self.assertEqual(reason_loss, "LOSS_COOLDOWN")
        self.assertGreater(rem_loss, 1400)

        win_rows = [
            {
                "symbol": "BTC/USD",
                "side": "buy",
                "state": "FILLED",
                "filled_qty": "0.01",
                "filled_avg_price": "77000",
                "created_at": (now_utc - timedelta(minutes=5)).isoformat(),
            },
            {
                "symbol": "BTC/USD",
                "side": "sell",
                "state": "FILLED",
                "filled_qty": "0.009978",
                "filled_avg_price": "78200",
                "created_at": (now_utc - timedelta(minutes=4)).isoformat(),
            },
        ]
        rem_win, reason_win = engine._argus_auto_symbol_cooldown_remaining(
            win_rows, "BTC/USD", now_utc=now_utc
        )
        self.assertEqual(reason_win, "WIN_COOLDOWN")
        self.assertTrue(600 < rem_win <= 660)

        # Anti-top-chase guard blocks extended re-entry above recent winning exit within 1 hour
        blocked, note = engine._argus_auto_top_chase_blocked(
            win_rows,
            "BTC/USD",
            "78600",
            regime={"extAboveEma9Pct": 0.45},
            now_utc=now_utc + timedelta(minutes=20),
        )
        self.assertTrue(blocked)
        self.assertIn("BTC/USD", note)

        # Pullback below the winning exit price is NOT blocked by anti-top-chase
        not_blocked, _ = engine._argus_auto_top_chase_blocked(
            win_rows,
            "BTC/USD",
            "77950",
            regime={"extAboveEma9Pct": 0.12},
            now_utc=now_utc + timedelta(minutes=20),
        )
        self.assertFalse(not_blocked)

    def test_adaptive_price_format_preserves_low_priced_crypto(self):
        self.assertEqual(engine.format_price(0.2035), 0.2035)
        self.assertEqual(engine.format_price(0.0061234567), 0.006123457)
        self.assertEqual(engine.format_price(80499.98), 80499.98)


    def test_partial_fill_marks_symbol_pending(self):
        self.rows = [
            {
                "client_order_id": "ARGUS-PAPER-TEST-AUTO-partial-buy",
                "broker_order_id": "partial-buy",
                "symbol": "BTC/USD",
                "side": "buy",
                "state": "PARTIALLY_FILLED",
                "filled_qty": "0.5",
                "filled_avg_price": "100",
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        ]
        positions, pending, _, _, _ = engine._argus_auto_position_state()
        self.assertIn("BTC/USD", pending)
        self.assertEqual(len(positions), 1)

    def test_position_ownership_is_conservative_and_quantity_mismatch_symmetric(self):
        positions = [
            {"symbol": "BTC/USD", "qty": "1.0"},
            {"symbol": "ETH/USD", "qty": "1.2"},
        ]
        expected = [
            {"symbol": "BTC/USD", "quantity": Decimal("1.0")},
            {"symbol": "ETH/USD", "quantity": Decimal("1.0")},
        ]
        annotated = engine.annotate_alpaca_position_ownership(positions, expected)
        self.assertEqual(annotated[0]["ownershipStatus"], "ARGUS_QUANTITY_MATCH")
        self.assertEqual(annotated[1]["ownershipStatus"], "SHARED_ACCOUNT_MISMATCH")
        self.assertEqual(
            engine._argus_auto_quantity_mismatch_pct("1.0", "1.2"),
            engine._argus_auto_quantity_mismatch_pct("1.2", "1.0"),
        )
        self.assertEqual(
            engine.annotate_alpaca_position_ownership(
                [{"symbol": "SOL/USD", "qty": "1"}], expected
            )[0]["ownershipLabel"],
            "OTHER / UNATTRIBUTED",
        )

    def test_cross_venue_divergence_policy_and_invalid_prices(self):
        self.assertTrue(engine._argus_auto_cross_venue_price_is_valid("100", "100.35"))
        self.assertFalse(engine._argus_auto_cross_venue_price_is_valid("100", "100.36"))
        self.assertFalse(engine._argus_auto_cross_venue_price_is_valid("0", "100"))
        self.assertFalse(engine._argus_auto_cross_venue_price_is_valid("100", "0"))

    def test_compute_alpaca_ledger_performance_tracks_realized_and_unrealized_pnl(self):
        order_rows = [
            {
                "symbol": "BTC/USD",
                "side": "buy",
                "filled_qty": "1.0",
                "filled_avg_price": "100.00",
            },
            {
                "symbol": "BTC/USD",
                "side": "sell",
                "filled_qty": "1.0",
                "filled_avg_price": "105.00",
            },
        ]
        gross_perf = engine.compute_alpaca_ledger_performance(
            order_rows=order_rows,
            unrealized_pl_usd=10.0,
            include_paper_state=False,
            deduct_estimated_sell_fees=False,
        )
        self.assertEqual(gross_perf["realizedPlUsd"], 5.0)
        self.assertEqual(gross_perf["weeklyNetProfitUsd"], 15.0)
        self.assertEqual(gross_perf["wins"], 1)
        self.assertEqual(gross_perf["losses"], 0)
        self.assertEqual(gross_perf["totalClosed"], 1)
        self.assertEqual(gross_perf["winRate"], 100.0)

        # Default call isolates from Local Simulation state and deducts exact 0.22% Alpaca crypto sell fee
        net_perf = engine.compute_alpaca_ledger_performance(
            order_rows=order_rows,
            unrealized_pl_usd=10.0,
        )
        self.assertEqual(net_perf["realizedPlUsd"], 4.769)
        self.assertEqual(net_perf["weeklyNetProfitUsd"], 14.77)
        self.assertEqual(net_perf["wins"], 1)

        # Commission-free US Equities (NVDA) do NOT have 0.22% crypto fee deducted
        eq_perf = engine.compute_alpaca_ledger_performance(
            order_rows=[
                {"symbol": "NVDA", "side": "buy", "filled_qty": "2.0", "filled_avg_price": "100.00"},
                {"symbol": "NVDA", "side": "sell", "filled_qty": "2.0", "filled_avg_price": "102.50"},
            ],
            unrealized_pl_usd=0.0,
        )
        self.assertEqual(eq_perf["realizedPlUsd"], 5.0)
        self.assertEqual(eq_perf["weeklyNetProfitUsd"], 5.0)

        # Open Alpaca crypto position formatter exposes net-after-0.44%-fee liquidation P/L
        formatted_pos = engine.format_alpaca_positions_for_argus(
            [
                {
                    "symbol": "BTCUSD",
                    "asset_class": "crypto",
                    "side": "long",
                    "avg_entry_price": "77379.70",
                    "current_price": "77507.30",
                    "market_value": "490.04",
                    "unrealized_pl": "0.8067",
                    "unrealized_plpc": "0.001649",
                }
            ]
        )
        self.assertEqual(len(formatted_pos), 1)
        self.assertAlmostEqual(formatted_pos[0]["pl_usd"], 0.8067, places=4)
        self.assertEqual(formatted_pos[0]["est_net_pl_usd"], -1.35)

    def test_v2_baseline_reset_archives_prior_orders_without_deleting_sqlite(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            meta_file = os.path.join(tmpdir, "meta.json")
            old_env = os.environ.get("ARGUS_ALPACA_META_FILE")
            os.environ["ARGUS_ALPACA_META_FILE"] = meta_file
            try:
                meta = engine.reset_alpaca_paper_baseline("TEST_RESET")
                self.assertEqual(meta["strategyEpoch"], "ARGUS_QUANT_V2")
                self.assertTrue(bool(meta["globalBaselineAt"]))
                baseline_dt = engine._parse_iso_utc(meta["globalBaselineAt"])
                old_row = {
                    "client_order_id": "ARGUS-PAPER-TEST-AUTO-old",
                    "broker": "ALPACA",
                    "account_mode": "PAPER",
                    "owner": "ARGUS_COMMAND",
                    "symbol": "AVAX/USD",
                    "side": "buy",
                    "state": "FILLED",
                    "broker_status": "filled",
                    "filled_qty": "57",
                    "filled_avg_price": "8.57",
                    "created_at": (baseline_dt - timedelta(minutes=10)).isoformat(),
                }
                new_row = {
                    "client_order_id": "ARGUS-PAPER-TEST-AUTO-new",
                    "broker": "ALPACA",
                    "account_mode": "PAPER",
                    "owner": "ARGUS_COMMAND",
                    "symbol": "BTC/USD",
                    "side": "buy",
                    "state": "FILLED",
                    "broker_status": "filled",
                    "filled_qty": "0.006",
                    "filled_avg_price": "77500",
                    "created_at": (baseline_dt + timedelta(seconds=5)).isoformat(),
                }
                formatted = engine.format_argus_execution_ledger([new_row, old_row])
                self.assertEqual(len(formatted), 1)
                self.assertEqual(formatted[0]["symbol"], "BTC/USD")
            finally:
                if old_env is None:
                    os.environ.pop("ARGUS_ALPACA_META_FILE", None)
                else:
                    os.environ["ARGUS_ALPACA_META_FILE"] = old_env

    def test_quant_v2_5m_regime_identifies_bullish_and_choppy_conditions(self):
        # Construct 60 rising 5m bars (parabolic RSI 100 blow-off)
        rising_klines = []
        price = 100.0
        for idx in range(60):
            open_p = price
            close_p = round(price * 1.0018, 4)
            high_p = round(close_p * 1.0010, 4)
            low_p = round(open_p * 0.9994, 4)
            rising_klines.append([idx * 300000, str(open_p), str(high_p), str(low_p), str(close_p), "1500"])
            price = close_p
        # Mix in regular pullbacks across 60 bars so RSI stays inside [50.0, 64.5],
        # EMA9 > EMA21 > EMA50, and price is not over-extended (> +0.48%) above EMA9.
        mixed_klines = []
        price = 100.0
        for idx in range(60):
            step = -0.0014 if idx % 3 == 1 else 0.0012
            open_p = price
            close_p = round(price * (1.0 + step), 4)
            high_p = round(max(open_p, close_p) * 1.0010, 4)
            low_p = round(min(open_p, close_p) * 0.9990, 4)
            mixed_klines.append([idx * 300000, str(open_p), str(high_p), str(low_p), str(close_p), "1500"])
            price = close_p
        regime = engine._compute_5m_quant_regime(mixed_klines, price)
        self.assertIsNotNone(regime)
        self.assertTrue(regime["bullishTrend"], f"Expected bullishTrend, got {regime}")
        self.assertGreater(regime["ema9"], regime["ema21"])
        self.assertGreaterEqual(regime["ema21"], regime["ema50"] * 0.9985)
        # Overbought parabolic blow-off (RSI 100) must NOT pass bullishTrend entry gate
        exhausted = engine._compute_5m_quant_regime(rising_klines, float(rising_klines[-1][4]))
        self.assertFalse(exhausted["bullishTrend"])
        # Dead-cat bounce inside a 5-hour EMA50 downtrend must also be vetoed
        downtrend_bounce = []
        price = 115.0
        for idx in range(52):
            open_p = price
            close_p = round(price * 0.9975, 4)
            downtrend_bounce.append([idx * 300000, str(open_p), str(open_p * 1.0005), str(close_p * 0.9995), str(close_p), "1500"])
            price = close_p
        for idx in range(52, 60):
            open_p = price
            close_p = round(price * 1.0014, 4)
            downtrend_bounce.append([idx * 300000, str(open_p), str(close_p * 1.0008), str(open_p * 0.9994), str(close_p), "1500"])
            price = close_p
        dead_cat = engine._compute_5m_quant_regime(downtrend_bounce, price)
        self.assertIsNotNone(dead_cat)
        self.assertFalse(dead_cat["bullishTrend"], f"Dead-cat bounce below EMA50 should be vetoed: {dead_cat}")

        # 1H Macro Structural Veto: bullish 15m series must be vetoed when 1H trend is in a deep downtrend
        bearish_1h = []
        p_1h = 120.0
        for idx in range(55):
            o_1h = p_1h
            c_1h = round(p_1h * 0.994, 4)
            bearish_1h.append([idx * 3600000, str(o_1h), str(o_1h * 1.001), str(c_1h * 0.999), str(c_1h), "5000"])
            p_1h = c_1h
        vetoed_by_1h = engine._compute_structural_quant_regime(
            mixed_klines, klines_1h=bearish_1h, mid_price=float(mixed_klines[-1][4])
        )
        self.assertIsNotNone(vetoed_by_1h)
        self.assertFalse(vetoed_by_1h["bullishTrend"])

        # Symmetric bi-directional bearish 15m/1H trend for RoboForex MT5 Shorts
        bearish_mixed = []
        b_price = 100.0
        for idx in range(60):
            step = 0.0014 if idx % 3 == 1 else -0.0012
            open_p = b_price
            close_p = round(b_price * (1.0 + step), 4)
            high_p = round(max(open_p, close_p) * 1.0010, 4)
            low_p = round(min(open_p, close_p) * 0.9990, 4)
            bearish_mixed.append([idx * 900000, str(open_p), str(high_p), str(low_p), str(close_p), "1500"])
            b_price = close_p
        bear_regime = engine._compute_structural_quant_regime(bearish_mixed, mid_price=b_price)
        self.assertIsNotNone(bear_regime)
        self.assertTrue(bear_regime["bearishTrend"], f"Expected bearishTrend, got {bear_regime}")

    def test_dynamic_entry_notional_scales_with_paper_buying_power(self):
        self.assertEqual(engine._argus_auto_entry_notional_usd(None), Decimal("12.00"))
        self.assertEqual(
            engine._argus_auto_entry_notional_usd({"buying_power": "250.00"}),
            Decimal("12.00"),
        )
        self.assertEqual(
            engine._argus_auto_entry_notional_usd({"buying_power": "100000.00"}),
            Decimal("500.00"),
        )

    def test_mt5_connect_validates_required_credentials(self):
        with self.assertRaises(RuntimeError):
            engine.mt5_connect_and_inspect({"login": "", "password": "", "server": ""})
        with self.assertRaises(RuntimeError):
            engine.mt5_connect_and_inspect(
                {"login": "abc", "password": "secret", "server": "RoboForex-ECN"}
            )

    def test_v1_1_0_risk_based_lot_sizing_and_magic_isolation(self):
        class DummySymInfo:
            volume_min = 0.01
            volume_max = 100.0
            volume_step = 0.01
            trade_tick_value = 1.0
            trade_tick_value_loss = 1.0
            trade_tick_size = 1.0
            trade_contract_size = 1.0
            point = 0.01

        class DummyAcct:
            equity = 1000.0
            balance = 1000.0
            margin_free = 1000.0
            currency = "EUR"

        class DummyMt5:
            ORDER_TYPE_BUY = 0
            ORDER_TYPE_SELL = 1

            @staticmethod
            def order_calc_profit(order_type, symbol, volume, price_open, price_close):
                return -abs(price_open - price_close) * volume

        # 1% of €1,000 = €10 risk budget. If SL distance on BTC is €600 per 1.0 lot,
        # then minimum 0.01 lot risks €6.00 (<= €10 budget) -> allowed at 0.01 lot.
        lots_ok, err_ok = engine._mt5_compute_risk_based_lot(
            DummyMt5, DummySymInfo(), "BTCUSD", "BUY", 70000.0, 69400.0, DummyAcct(), risk_pct_override=1.0
        )
        self.assertEqual(lots_ok, 0.01)
        self.assertIsNone(err_ok)

        # If SL distance on BTC is €2,000 per 1.0 lot, minimum 0.01 lot risks €20.00 (> €10 * 1.25) -> blocked!
        lots_blocked, err_blocked = engine._mt5_compute_risk_based_lot(
            DummyMt5, DummySymInfo(), "BTCUSD", "BUY", 70000.0, 68000.0, DummyAcct(), risk_pct_override=1.0
        )
        self.assertIsNone(lots_blocked)
        self.assertIn("Risk Gate blocked", err_blocked)

        # Magic set always includes legacy 202604 plus deterministic account CRC32 magic
        magic_set = engine._get_argus_magic_set("VANTAGE_MT5", "26228403")
        self.assertIn(202604, magic_set)
        self.assertEqual(len(magic_set), 2)

    def test_v1_1_0_universal_chop_gate_and_r_multiple_exits(self):
        # 1. Alternating sideways whip-saw bars -> Efficiency Ratio near 0 -> blocked by Universal Chop Gate
        choppy_bars = []
        base = 100.0
        for i in range(60):
            c = base + (0.40 if i % 2 == 0 else -0.40)
            choppy_bars.append([i * 900000, str(base), str(c + 0.25), str(c - 0.25), str(c), "1000"])
        chop_res = engine.evaluate_universal_chop_gate(choppy_bars, side="BUY")
        self.assertTrue(chop_res["chopBlocked"])
        self.assertLess(chop_res["efficiencyRatio"], 0.24)

        # 2. Sub-1R protection: +0.20R and +0.65R on reversal NEVER market-close or choke initial SL
        for curr_px, peak_px in ((100.20, 100.25), (100.65, 100.70)):
            no_early_close = engine._argus_auto_exit_reason(
                100.0,
                curr_px,
                signal="SELL",
                peak_bid=peak_px,
                hold_seconds=300,
                imbalance_pct=-18.0,
                symbol="EUR/USD",
                broker="VANTAGE_MT5",
                side="BUY",
                initial_sl_price=99.0,  # 1R = 1.00
            )
            self.assertIsNone(no_early_close)
            unarmed = engine._compute_dynamic_trailing_brackets(
                100.0,
                curr_px,
                peak_px,
                broker="VANTAGE_MT5",
                symbol="EUR/USD",
                side="BUY",
                signal="SELL",
                imbalance_pct=-18.0,
                initial_sl_price=99.0,
            )
            self.assertFalse(unarmed["trailingArmed"])
            self.assertEqual(unarmed["stopPrice"], 99.0)

        # 3. Stage 1 (+1.00R): Arms Breakeven + fee/spread buffer (100.14) without premature close
        be_armed = engine._compute_dynamic_trailing_brackets(
            100.0,
            101.00,
            101.05,
            broker="VANTAGE_MT5",
            symbol="EUR/USD",
            side="BUY",
            initial_sl_price=99.0,
        )
        self.assertTrue(be_armed["trailingArmed"])
        self.assertGreater(be_armed["stopPrice"], 100.0)

        # 4. Stage 2 (+1.35R+): Breathing trail follows peak with 0.55R gap (101.60 -> 101.05)
        runner_trail = engine._compute_dynamic_trailing_brackets(
            100.0,
            101.50,
            101.60,
            broker="VANTAGE_MT5",
            symbol="EUR/USD",
            side="BUY",
            initial_sl_price=99.0,
        )
        self.assertTrue(runner_trail["trailingArmed"])
        self.assertAlmostEqual(runner_trail["stopPrice"], 101.05, places=2)

        # 5. At >= +1.10R with >= 0.30R pullback on reversal, reversal harvest locks gains cleanly
        harvest_ok = engine._argus_auto_exit_reason(
            100.0,
            101.15,
            signal="SELL",
            peak_bid=101.55,
            hold_seconds=300,
            imbalance_pct=-18.0,
            symbol="EUR/USD",
            broker="VANTAGE_MT5",
            side="BUY",
            initial_sl_price=99.0,
        )
        self.assertEqual(harvest_ok, "DYNAMIC_TREND_REVERSAL_HARVEST")

    def test_v1_1_0_per_pillar_evolution_and_walk_forward_backtester(self):
        import json
        import time
        with tempfile.TemporaryDirectory() as tmpdir:
            old_state = engine.STATE_FILE
            engine.STATE_FILE = os.path.join(tmpdir, "state.json")
            try:
                # Seed a prediction where ML voted BUY, TA voted SELL, and price rose
                evo_path = os.path.join(tmpdir, "argus_evolution_ledger.json")
                with open(evo_path, "w", encoding="utf-8") as f:
                    json.dump(
                        {
                            "weights": {"ml": 0.25, "ta": 0.25, "smt_ict": 0.25, "vol_bubble": 0.25},
                            "stats": {
                                "ml": {"wins": 5, "total": 10},
                                "ta": {"wins": 5, "total": 10},
                                "smt_ict": {"wins": 5, "total": 10},
                                "vol_bubble": {"wins": 5, "total": 10},
                            },
                            "last_signals": {
                                "BTC/USD": {
                                    "signal": "BUY",
                                    "price": 100.0,
                                    "ts": time.time() - 120,
                                    "pillar_votes": {"ml": "BUY", "ta": "SELL", "smt_ict": "BUY", "vol_bubble": "WAIT"},
                                }
                            },
                        },
                        f,
                    )
                weights = engine._load_and_update_evolution_weights(
                    "BTC/USD", 101.0, "BUY", {"ml": "BUY", "ta": "BUY", "smt_ict": "BUY", "vol_bubble": "BUY"}
                )
                # ML agreed with rising price (6/11) so its weight exceeds TA which dissented (5/11)
                self.assertGreater(weights["ml"], weights["ta"])
            finally:
                engine.STATE_FILE = old_state

        # Walk-forward backtester runs deterministically on provided bars
        bars = []
        px = 100.0
        for idx in range(120):
            step = -0.0012 if idx % 4 == 1 else 0.0016
            o_p = px
            c_p = round(px * (1.0 + step), 4)
            bars.append([idx * 300000, str(o_p), str(max(o_p, c_p) * 1.001), str(min(o_p, c_p) * 0.999), str(c_p), "1500"])
            px = c_p
        bt = engine.run_strategy_backtest(
            symbol="BTC/USD",
            strategy_preset="APEX_5M_HYBRID",
            risk_pct=1.0,
            broker="VANTAGE_MT5",
            klines_override=bars,
        )
        self.assertTrue(bt["success"])
        self.assertEqual(bt["symbol"], "BTC/USD")
        self.assertIn("profitFactor", bt)
        self.assertIn("expectancyR", bt)
        self.assertIn("maxDrawdownPct", bt)

    def test_v1_1_1_settle_high_water_mark_mt5_and_alpaca(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            old_state = engine.STATE_FILE
            old_ledger = engine.ORDER_LEDGER_FILE
            engine.STATE_FILE = os.path.join(tmpdir, "state.json")
            engine.ORDER_LEDGER_FILE = os.path.join(tmpdir, "ledger.sqlite3")
            try:
                res1 = engine.settle_high_water_mark("VANTAGE_MT5", "REAL", 125.50)
                self.assertTrue(res1["success"])
                self.assertEqual(res1["settledHighWaterMark"], 125.50)

                # Lower profit never regresses HWM
                res2 = engine.settle_high_water_mark("VANTAGE_MT5", "REAL", 80.00)
                self.assertEqual(res2["settledHighWaterMark"], 125.50)

                # Higher profit advances HWM
                res3 = engine.settle_high_water_mark("VANTAGE_MT5", "REAL", 210.75)
                self.assertEqual(res3["settledHighWaterMark"], 210.75)

                # Alpaca HWM settlement
                alp_res = engine.settle_high_water_mark("ALPACA", "REAL", 340.25)
                self.assertTrue(alp_res["success"])
                self.assertEqual(alp_res["settledHighWaterMark"], 340.25)
                self.assertEqual(alp_res["settledHighWaterMarkUsd"], "340.25")
            finally:
                engine.STATE_FILE = old_state
                engine.ORDER_LEDGER_FILE = old_ledger

    def test_v1_1_1_all_five_presets_backtest_and_true_ml_win_prob(self):
        bars = []
        px = 100.0
        for idx in range(140):
            step = -0.0010 if idx % 5 == 1 else 0.0018
            o_p = px
            c_p = round(px * (1.0 + step), 4)
            bars.append([
                idx * 300000,
                str(o_p),
                str(max(o_p, c_p) * 1.0012),
                str(min(o_p, c_p) * 0.9988),
                str(c_p),
                "1800",
            ])
            px = c_p

        for preset_name in (
            "QUANT_V4_1H_15M",
            "APEX_5M_HYBRID",
            "STOCHASTIC_SMC",
            "MARKOV_SMC_VOTING",
            "CUSTOM_MANUAL",
        ):
            res = engine.run_strategy_backtest(
                symbol="EUR/USD",
                strategy_preset=preset_name,
                risk_pct=1.0,
                broker="VANTAGE_MT5",
                klines_override=bars,
            )
            self.assertTrue(res["success"], f"Preset {preset_name} failed backtest")
            self.assertEqual(res["strategyPreset"], preset_name)

    def test_v1_1_2_multi_month_bisect_gap_and_spread_gate_backtester(self):
        import time
        # Build a multi-month synthetic bar dataset with real timestamps, spread spikes, and a weekend gap
        start_ts_ms = 1770000000000  # UTC epoch ms
        bars = []
        px = 1.0800
        for idx in range(250):
            step = -0.0004 if idx % 6 == 2 else 0.0007
            o_p = px
            # Introduce a downward gap at bar 120 to test Gap Protection
            if idx == 120:
                o_p = round(px * 0.985, 5)
            c_p = round(o_p * (1.0 + step), 5)
            # Introduce a huge spread spike at bar 85 to test Spread Gate
            sp_pts = 450 if idx in (85, 86, 87) else 10
            bars.append([
                start_ts_ms + idx * 300000,
                str(o_p),
                str(round(max(o_p, c_p) * 1.0006, 5)),
                str(round(min(o_p, c_p) * 0.9994, 5)),
                str(c_p),
                "2200",
                sp_pts,
            ])
            px = c_p

        t0 = time.time()
        res = engine.run_strategy_backtest(
            symbol="EUR/USD",
            strategy_preset="CUSTOM_MANUAL",
            risk_pct=1.0,
            broker="VANTAGE_MT5",
            klines_override=bars,
            months=6,
        )
        elapsed = time.time() - t0
        self.assertTrue(res["success"])
        self.assertLess(elapsed, 2.0)
        self.assertIn("monthlyBreakdown", res)
        self.assertIn("allTrades", res)
        self.assertIn("dataFrom", res)
        self.assertIn("dataTo", res)
        self.assertIn("skippedBySpreadGate", res)
        self.assertIn("skippedByRiskGate", res)

    def test_v1_1_5_prop_guard_daily_loss_pre_trade_room_and_reset(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            old_guard_state = os.environ.get("ARGUS_GUARD_STATE_FILE")
            os.environ["ARGUS_GUARD_STATE_FILE"] = os.path.join(tmpdir, "guard_state.json")
            try:
                cfg = {
                    "enabled": True,
                    "preset": "FTMO_2STEP_SAFE",
                    "startingCapital": 100000.0,
                    "dailyLossPct": 3.5,
                    "dailyResetHourUtc": 23,
                    "maxLossPct": 8.0,
                    "maxLossMode": "STATIC",
                    "profitTargetPct": 10.0,
                    "dailyProfitCapPct": 0.0,
                    "minHoldSeconds": 60,
                    "maxDailyRequests": 1500,
                    "preWeekendClose": False,
                    "preWeekendCloseMinutes": 30,
                }
                day1_morning = datetime(2026, 11, 18, 10, 0, tzinfo=timezone.utc)
                r_ok = engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=100000.0,
                    balance=100000.0,
                    risk_pct_per_trade=1.0,
                    now_utc=day1_morning,
                    config_override=cfg,
                )
                self.assertEqual(r_ok["status"], "ARMED")
                self.assertFalse(r_ok["entriesBlocked"])
                self.assertFalse(r_ok["locked"])

                # -3.0% daily drawdown leaves 0.5% room < 1.0% Risk/Trade -> Pre-Trade Room Check pauses new entries
                r_room = engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=97000.0,
                    balance=100000.0,
                    risk_pct_per_trade=1.0,
                    now_utc=day1_morning + timedelta(hours=1),
                    config_override=cfg,
                )
                self.assertTrue(r_room["preTradeRoomBlocked"])
                self.assertTrue(r_room["entriesBlocked"])
                self.assertFalse(r_room["locked"])
                self.assertFalse(r_room["shouldLiquidate"])

                # -3.6% breaches 3.5% Daily Loss Guard -> locks & liquidates
                r_breach = engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=96400.0,
                    balance=100000.0,
                    risk_pct_per_trade=1.0,
                    now_utc=day1_morning + timedelta(hours=2),
                    config_override=cfg,
                )
                self.assertTrue(r_breach["locked"])
                self.assertEqual(r_breach["lockType"], "DAILY_LOSS_LIMIT")
                self.assertTrue(r_breach["shouldLiquidate"])
                self.assertTrue(r_breach["entriesBlocked"])

                # After 23:00 UTC (00:00 CET) reset, daily lock auto-clears and dayStartEquity refreshes
                day2_reset = datetime(2026, 11, 18, 23, 5, tzinfo=timezone.utc)
                r_next = engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=96400.0,
                    balance=96400.0,
                    risk_pct_per_trade=1.0,
                    now_utc=day2_reset,
                    config_override=cfg,
                )
                self.assertFalse(r_next["locked"])
                self.assertEqual(r_next["dayStartEquity"], 96400.0)
                self.assertEqual(r_next["dailyLossUsedPct"], 0.0)
            finally:
                if old_guard_state is None:
                    os.environ.pop("ARGUS_GUARD_STATE_FILE", None)
                else:
                    os.environ["ARGUS_GUARD_STATE_FILE"] = old_guard_state

    def test_v1_1_5_prop_guard_static_vs_trailing_eod_and_profit_target(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            old_guard_state = os.environ.get("ARGUS_GUARD_STATE_FILE")
            os.environ["ARGUS_GUARD_STATE_FILE"] = os.path.join(tmpdir, "guard_state.json")
            try:
                eod_cfg = {
                    "enabled": True,
                    "preset": "FTMO_1STEP_SAFE",
                    "startingCapital": 100000.0,
                    "dailyLossPct": 0.0,
                    "dailyResetHourUtc": 23,
                    "maxLossPct": 8.0,
                    "maxLossMode": "TRAILING_EOD",
                    "profitTargetPct": 10.0,
                    "dailyProfitCapPct": 0.0,
                    "minHoldSeconds": 60,
                    "maxDailyRequests": 1500,
                    "preWeekendClose": False,
                    "preWeekendCloseMinutes": 30,
                }
                # Day 1 finishes up at 105,000
                engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=100000.0,
                    balance=100000.0,
                    now_utc=datetime(2026, 11, 16, 12, 0, tzinfo=timezone.utc),
                    config_override=eod_cfg,
                )
                engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=105000.0,
                    balance=105000.0,
                    now_utc=datetime(2026, 11, 16, 20, 0, tzinfo=timezone.utc),
                    config_override=eod_cfg,
                )
                # Day 2 rolls over -> EOD peak locks at 105,000
                r_day2 = engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=105000.0,
                    balance=105000.0,
                    now_utc=datetime(2026, 11, 17, 1, 0, tzinfo=timezone.utc),
                    config_override=eod_cfg,
                )
                self.assertEqual(r_day2["eodPeakEquity"], 105000.0)
                self.assertFalse(r_day2["locked"])

                # Dropping to 96,500 is only -3.5% below 100k static, but -8.10% below 105k EOD peak -> MAX_LOSS_LIMIT
                r_eod_hit = engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=96500.0,
                    balance=96500.0,
                    now_utc=datetime(2026, 11, 17, 15, 0, tzinfo=timezone.utc),
                    config_override=eod_cfg,
                )
                self.assertTrue(r_eod_hit["locked"])
                self.assertEqual(r_eod_hit["lockType"], "MAX_LOSS_LIMIT")
                self.assertTrue(r_eod_hit["shouldLiquidate"])

                # Per-slot isolation: VANTAGE_MT5 slot is unaffected and hits Profit Target Lock independently
                static_cfg = {**eod_cfg, "maxLossMode": "STATIC", "profitTargetPct": 10.0}
                r_other_slot = engine.evaluate_compliance_guard(
                    broker="VANTAGE_MT5",
                    account_mode="PAPER",
                    equity=110100.0,
                    balance=110100.0,
                    now_utc=datetime(2026, 11, 17, 15, 5, tzinfo=timezone.utc),
                    config_override=static_cfg,
                )
                self.assertTrue(r_other_slot["locked"])
                self.assertEqual(r_other_slot["lockType"], "PROFIT_TARGET_REACHED")
                self.assertTrue(r_other_slot["shouldLiquidate"])

                # Profit target lock persists across midnight until manually unlocked
                r_persist = engine.evaluate_compliance_guard(
                    broker="VANTAGE_MT5",
                    account_mode="PAPER",
                    equity=110100.0,
                    balance=110100.0,
                    now_utc=datetime(2026, 11, 18, 1, 0, tzinfo=timezone.utc),
                    config_override=static_cfg,
                )
                self.assertTrue(r_persist["locked"])
                self.assertEqual(r_persist["lockType"], "PROFIT_TARGET_REACHED")
            finally:
                if old_guard_state is None:
                    os.environ.pop("ARGUS_GUARD_STATE_FILE", None)
                else:
                    os.environ["ARGUS_GUARD_STATE_FILE"] = old_guard_state

    def test_v1_1_5_prop_guard_daily_profit_cap_and_pre_weekend_flat(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            old_guard_state = os.environ.get("ARGUS_GUARD_STATE_FILE")
            os.environ["ARGUS_GUARD_STATE_FILE"] = os.path.join(tmpdir, "guard_state.json")
            try:
                cap_cfg = {
                    "enabled": True,
                    "preset": "CUSTOM",
                    "startingCapital": 100000.0,
                    "dailyLossPct": 3.5,
                    "dailyResetHourUtc": 23,
                    "maxLossPct": 8.0,
                    "maxLossMode": "STATIC",
                    "profitTargetPct": 0.0,
                    "dailyProfitCapPct": 2.0,
                    "minHoldSeconds": 0,
                    "maxDailyRequests": 1500,
                    "preWeekendClose": False,
                    "preWeekendCloseMinutes": 30,
                }
                t0 = datetime(2026, 11, 19, 10, 0, tzinfo=timezone.utc)
                engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=100000.0,
                    balance=100000.0,
                    now_utc=t0,
                    config_override=cap_cfg,
                )
                r_cap = engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=102100.0,
                    balance=102100.0,
                    now_utc=t0 + timedelta(hours=2),
                    config_override=cap_cfg,
                )
                self.assertTrue(r_cap["locked"])
                self.assertEqual(r_cap["lockType"], "DAILY_PROFIT_CAP")
                self.assertTrue(r_cap["shouldLiquidate"])

                # Pre-Weekend Auto-Flat: Friday Nov 20, 2026 (EST = UTC-5 -> 16:45 ET = 21:45 UTC)
                wknd_cfg = {
                    **cap_cfg,
                    "dailyProfitCapPct": 0.0,
                    "preWeekendClose": True,
                    "preWeekendCloseMinutes": 30,
                }
                fri_before = datetime(2026, 11, 20, 20, 0, tzinfo=timezone.utc)  # 15:00 EST
                r_before = engine.evaluate_compliance_guard(
                    broker="ROBOFOREX_MT5",
                    account_mode="PAPER",
                    equity=100000.0,
                    balance=100000.0,
                    now_utc=fri_before,
                    config_override=wknd_cfg,
                )
                self.assertFalse(r_before["locked"])

                fri_window = datetime(2026, 11, 20, 21, 20, tzinfo=timezone.utc)  # 16:20 EST (25m before close)
                r_wknd = engine.evaluate_compliance_guard(
                    broker="ROBOFOREX_MT5",
                    account_mode="PAPER",
                    equity=100000.0,
                    balance=100000.0,
                    now_utc=fri_window,
                    config_override=wknd_cfg,
                )
                self.assertTrue(r_wknd["locked"])
                self.assertEqual(r_wknd["lockType"], "PRE_WEEKEND_FLAT")
                self.assertTrue(r_wknd["shouldLiquidate"])
            finally:
                if old_guard_state is None:
                    os.environ.pop("ARGUS_GUARD_STATE_FILE", None)
                else:
                    os.environ["ARGUS_GUARD_STATE_FILE"] = old_guard_state

    def test_v1_1_5_min_hold_time_request_cap_and_live_status_bridge(self):
        import json

        # 1. Minimum Hold Time blocks premature Take-Profit at 10s, allows TP at 65s, and NEVER blocks Emergency SL
        self.assertIsNone(
            engine._argus_auto_exit_reason(
                "100",
                "103.50",
                "WAIT",
                hold_seconds=10,
                symbol="BTC/USD",
                broker="ALPACA",
                min_hold_seconds=60,
            )
        )
        self.assertEqual(
            engine._argus_auto_exit_reason(
                "100",
                "103.50",
                "WAIT",
                hold_seconds=65,
                symbol="BTC/USD",
                broker="ALPACA",
                min_hold_seconds=60,
            ),
            "TAKE_PROFIT",
        )
        self.assertEqual(
            engine._argus_auto_exit_reason(
                "100",
                "98.50",
                "WAIT",
                hold_seconds=10,
                symbol="BTC/USD",
                broker="ALPACA",
                min_hold_seconds=60,
            ),
            "EMERGENCY_STOP_LOSS",
        )

        # 2. MT5 Daily Request Counter + Ceiling & Credential-Free argus_live_status.json Export
        with tempfile.TemporaryDirectory() as tmpdir:
            old_meta = os.environ.get("ARGUS_MT5_META_FILE")
            old_guard_state = os.environ.get("ARGUS_GUARD_STATE_FILE")
            old_live_status = os.environ.get("ARGUS_LIVE_STATUS_FILE")
            live_status_file = os.path.join(tmpdir, "argus_live_status.json")
            os.environ["ARGUS_MT5_META_FILE"] = os.path.join(tmpdir, "mt5_meta.json")
            os.environ["ARGUS_GUARD_STATE_FILE"] = os.path.join(tmpdir, "guard_state.json")
            os.environ["ARGUS_LIVE_STATUS_FILE"] = live_status_file
            try:
                self.assertEqual(engine._mt5_get_daily_request_count(), 0)
                engine._mt5_record_server_request(1500)
                self.assertEqual(engine._mt5_get_daily_request_count(), 1500)

                req_guard = engine.evaluate_compliance_guard(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    equity=100000.0,
                    balance=100000.0,
                    mt5_daily_requests=engine._mt5_get_daily_request_count(),
                    config_override={
                        "enabled": True,
                        "preset": "FTMO_2STEP_SAFE",
                        "startingCapital": 100000.0,
                        "dailyLossPct": 3.5,
                        "dailyResetHourUtc": 23,
                        "maxLossPct": 8.0,
                        "maxLossMode": "STATIC",
                        "profitTargetPct": 10.0,
                        "dailyProfitCapPct": 0.0,
                        "minHoldSeconds": 60,
                        "maxDailyRequests": 1500,
                        "profitTargetPct": 10.2,
                        "preWeekendClose": False,
                        "preWeekendCloseMinutes": 30,
                    },
                )
                self.assertTrue(req_guard["requestCapReached"])
                self.assertTrue(req_guard["entriesBlocked"])
                self.assertFalse(req_guard["locked"])
                self.assertFalse(req_guard["shouldLiquidate"])

                wrote = engine.write_live_status_bridge(
                    broker="FTMO_MT5",
                    account_mode="PAPER",
                    account={
                        "equityUsd": 100000.0,
                        "balanceUsd": 100000.0,
                        "currency": "EUR",
                        "login": "9999999",
                        "password": "should-never-leak-password",
                        "apiKey": "should-never-leak-apiKey",
                        "secretKey": "should-never-leak-secretKey",
                    },
                    positions=[{"symbol": "BTC/USD"}],
                    guard_report=req_guard,
                    autopilot_enabled=True,
                    status_message="FTMO guard test",
                )
                self.assertTrue(wrote)
                self.assertTrue(os.path.exists(live_status_file))
                raw_text = Path(live_status_file).read_text(encoding="utf-8")
                parsed_status = json.loads(raw_text)
                self.assertEqual(parsed_status["activeSlot"], "FTMO_MT5_PAPER")
                guard_slot = parsed_status["slots"]["FTMO_MT5_PAPER"]["guard"]
                self.assertEqual(guard_slot["mt5DailyRequests"], 1500)
                self.assertEqual(guard_slot["startingCapital"], 100000.0)
                self.assertEqual(guard_slot["profitTargetPct"], 10.2)
                self.assertEqual(guard_slot["dailyLossPct"], 3.5)
                self.assertEqual(guard_slot["maxLossPct"], 8.0)
                self.assertEqual(guard_slot["maxLossMode"], "STATIC")
                self.assertTrue(guard_slot["blockReason"])
                for forbidden in ("password", "apiKey", "secretKey", "login"):
                    self.assertNotIn(forbidden, raw_text)
            finally:
                if old_meta is None:
                    os.environ.pop("ARGUS_MT5_META_FILE", None)
                else:
                    os.environ["ARGUS_MT5_META_FILE"] = old_meta
                if old_guard_state is None:
                    os.environ.pop("ARGUS_GUARD_STATE_FILE", None)
                else:
                    os.environ["ARGUS_GUARD_STATE_FILE"] = old_guard_state
                if old_live_status is None:
                    os.environ.pop("ARGUS_LIVE_STATUS_FILE", None)
                else:
                    os.environ["ARGUS_LIVE_STATUS_FILE"] = old_live_status

    def test_v1_1_6_exclusive_markets_registration_and_binance_mirror_failover(self):
        from unittest import mock

        # 1. Exclusive Markets MT5 registered & validated
        self.assertTrue(engine._is_mt5_broker("EXCLUSIVEMARKETS_MT5"))
        self.assertIn("EXCLUSIVEMARKETS_MT5", engine.MT5_BROKER_REGISTRY)
        self.assertEqual(
            engine.MT5_BROKER_REGISTRY["EXCLUSIVEMARKETS_MT5"]["label"],
            "Exclusive Markets MT5",
        )
        self.assertIn(
            "exclusivemarkets",
            engine.MT5_BROKER_REGISTRY["EXCLUSIVEMARKETS_MT5"]["server_keywords"],
        )
        with self.assertRaises(RuntimeError):
            engine.mt5_connect_and_inspect(
                {"login": "", "password": "", "server": "ExclusiveMarkets-Demo"},
                broker="EXCLUSIVEMARKETS_MT5",
            )

        # 2. fetch_json fails over to official Binance mirror on TLS handshake timeout
        requested_urls = []

        class _FakeResp:
            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def read(self):
                return b'{"status": "ok", "mirror": true}'

        def _fake_urlopen(req, timeout=10):
            requested_urls.append(req.full_url)
            if len(requested_urls) == 1:
                raise TimeoutError("_ssl.c:1059: The handshake operation timed out")
            return _FakeResp()

        with (
            mock.patch.object(engine.urllib.request, "urlopen", side_effect=_fake_urlopen),
            mock.patch.object(engine.time, "sleep"),
        ):
            payload = engine.fetch_json(
                "https://api.binance.com/api/v3/depth?symbol=BTCUSDT&limit=20"
            )

        self.assertEqual(payload, {"status": "ok", "mirror": True})
        self.assertEqual(len(requested_urls), 2)
        self.assertTrue(requested_urls[0].startswith("https://api.binance.com/"))
        self.assertTrue(requested_urls[1].startswith("https://api1.binance.com/"))

    def test_v1_1_6_local_simulation_public_universe_and_connection_test(self):
        import contextlib
        import io
        import json
        from unittest import mock

        day_utc = datetime(2026, 10, 28, 14, 30, tzinfo=timezone.utc)  # Wed 10:30 EDT
        saved_alpaca = dict(engine._ACTIVE_ALPACA_SESSION_CREDS)
        try:
            # Without Alpaca keys, LOCAL_SIMULATION restricts Day Shift to 13 public-feed assets
            engine._ACTIVE_ALPACA_SESSION_CREDS.clear()
            sim_no_keys = engine.get_trading_shift_profile("LOCAL_SIMULATION", now_utc=day_utc)
            self.assertIn("BTC/USD", sim_no_keys["scanBasket"])
            self.assertIn("XAU/USD", sim_no_keys["scanBasket"])
            self.assertIn("EUR/USD", sim_no_keys["scanBasket"])
            self.assertIn("GBP/USD", sim_no_keys["scanBasket"])
            self.assertNotIn("SPY", sim_no_keys["scanBasket"])
            self.assertNotIn("NVDA", sim_no_keys["scanBasket"])
            self.assertNotIn("XAG/USD", sim_no_keys["scanBasket"])
            self.assertNotIn("WTI/USD", sim_no_keys["scanBasket"])

            # With Alpaca keys configured, Equities & ETFs unlock in LOCAL_SIMULATION
            engine._ACTIVE_ALPACA_SESSION_CREDS.update({"apiKey": "PKTEST", "secretKey": "SKTEST"})
            sim_with_keys = engine.get_trading_shift_profile("LOCAL_SIMULATION", now_utc=day_utc)
            self.assertIn("SPY", sim_with_keys["scanBasket"])
            self.assertIn("XAG/USD", sim_with_keys["scanBasket"])
        finally:
            engine._ACTIVE_ALPACA_SESSION_CREDS.clear()
            engine._ACTIVE_ALPACA_SESSION_CREDS.update(saved_alpaca)

        # TEST_BROKER_CONNECTION on LOCAL_SIMULATION returns a verified sandbox snapshot
        with tempfile.TemporaryDirectory() as tmpdir:
            old_state_file = engine.STATE_FILE
            engine.STATE_FILE = os.path.join(tmpdir, "sim_state.json")
            buf = io.StringIO()
            try:
                with (
                    mock.patch.dict(
                        os.environ,
                        {
                            "ARGUS_ACTION": "TEST_BROKER_CONNECTION",
                            "ARGUS_BROKER": "LOCAL_SIMULATION",
                            "ARGUS_ACCOUNT_MODE": "PAPER",
                        },
                        clear=False,
                    ),
                    mock.patch.object(
                        engine,
                        "read_engine_runtime",
                        return_value={
                            "broker": "LOCAL_SIMULATION",
                            "accountMode": "PAPER",
                            "credentials": {},
                        },
                    ),
                    contextlib.redirect_stdout(buf),
                ):
                    engine.main()
            finally:
                engine.STATE_FILE = old_state_file

            result = json.loads(buf.getvalue().strip())
            self.assertTrue(result["success"])
            self.assertEqual(result["broker"], "LOCAL_SIMULATION")
            self.assertEqual(result["accountMode"], "PAPER")
            self.assertEqual(result["account"]["accountNumberMasked"], "SANDBOX-10K")
            self.assertEqual(result["account"]["balanceUsd"], 10000.0)

    def test_v1_1_8_mt5_live_advisories_and_weekend_suppression(self):
        from types import SimpleNamespace

        class _FakeMt5:
            SYMBOL_TRADE_MODE_DISABLED = 0
            SYMBOL_TRADE_MODE_CLOSEONLY = 3

            def __init__(self, term_allowed, symbols_map, ticks_map):
                self._term_allowed = term_allowed
                self._symbols = symbols_map
                self._ticks = ticks_map

            def terminal_info(self):
                return SimpleNamespace(trade_allowed=self._term_allowed)

            def symbol_info(self, sym):
                return self._symbols.get(sym)

            def symbol_select(self, sym, enable):
                return sym in self._symbols

            def symbols_get(self, group=None):
                return []

            def symbol_info_tick(self, sym):
                return self._ticks.get(sym)

        # 1. Active Wednesday session (10:00 EST / 15:00 UTC): detects maintenance, algo OFF,
        #    close-only & disabled halts, wide spread spike, and broker 3x swap rollover day
        wed_utc = datetime(2026, 11, 18, 15, 0, tzinfo=timezone.utc)
        wed_mt5 = _FakeMt5(
            term_allowed=False,
            symbols_map={
                "XAUUSD": SimpleNamespace(
                    visible=True,
                    trade_mode=3,
                    swap_rollover3days=3,
                    swap_long=-12.5,
                    swap_short=4.2,
                ),
                "EURUSD": SimpleNamespace(
                    visible=True,
                    trade_mode=0,
                    swap_rollover3days=3,
                    swap_long=-3.1,
                    swap_short=1.0,
                ),
                "BTCUSD": SimpleNamespace(
                    visible=True,
                    trade_mode=4,
                    swap_rollover3days=5,
                    swap_long=-1.0,
                    swap_short=-1.0,
                ),
            },
            ticks_map={
                "BTCUSD": SimpleNamespace(bid=90000.0, ask=90450.0),
            },
        )
        wed_advisories = engine.collect_mt5_live_advisories(
            wed_mt5,
            SimpleNamespace(trade_allowed=False),
            broker_upper="FTMO_MT5",
            broker_label="FTMO MT5",
            open_positions=[],
            now_utc=wed_utc,
        )
        categories = {item["category"] for item in wed_advisories}
        self.assertEqual(
            categories,
            {"MAINTENANCE", "TERMINAL_STATUS", "SYMBOL_HALT", "SPREAD_SPIKE", "SWAP_NOTICE"},
        )
        halt_item = next(i for i in wed_advisories if i["category"] == "SYMBOL_HALT")
        self.assertIn("XAU/USD", halt_item["affectedSymbols"])
        self.assertIn("EUR/USD", halt_item["affectedSymbols"])

        # 2. Saturday weekend session: disabled FX/Metals symbols must NOT trigger false halt alarms
        sat_utc = datetime(2026, 11, 21, 15, 0, tzinfo=timezone.utc)
        sat_mt5 = _FakeMt5(
            term_allowed=True,
            symbols_map={
                "XAUUSD": SimpleNamespace(
                    visible=True,
                    trade_mode=0,
                    swap_rollover3days=3,
                    swap_long=-12.5,
                    swap_short=4.2,
                ),
                "EURUSD": SimpleNamespace(
                    visible=True,
                    trade_mode=0,
                    swap_rollover3days=3,
                    swap_long=-3.1,
                    swap_short=1.0,
                ),
                "BTCUSD": SimpleNamespace(
                    visible=True,
                    trade_mode=4,
                    swap_rollover3days=3,
                    swap_long=-1.0,
                    swap_short=-1.0,
                ),
            },
            ticks_map={
                "BTCUSD": SimpleNamespace(bid=90000.0, ask=90020.0),
            },
        )
        sat_advisories = engine.collect_mt5_live_advisories(
            sat_mt5,
            SimpleNamespace(trade_allowed=True),
            broker_upper="FTMO_MT5",
            broker_label="FTMO MT5",
            open_positions=[],
            now_utc=sat_utc,
        )
        self.assertEqual(sat_advisories, [])

    def test_v1_1_9_xag_silver_mt5_resolution_and_advisories(self):
        from types import SimpleNamespace

        class _FakeResolveMt5:
            SYMBOL_TRADE_MODE_DISABLED = 0

            def __init__(self, direct_symbols, wildcard_symbols=None):
                self._direct = dict(direct_symbols)
                self._wildcard = list(wildcard_symbols or [])
                self.queried_groups = []
                self.selected = []

            def symbol_info(self, sym):
                return self._direct.get(sym)

            def symbol_select(self, sym, enable):
                self.selected.append((sym, bool(enable)))
                return True

            def symbols_get(self, group=None):
                self.queried_groups.append(group)
                if not group:
                    return list(self._wildcard)
                needle = str(group).strip("*").upper()
                return [
                    obj
                    for obj in self._wildcard
                    if needle in str(getattr(obj, "name", "")).upper()
                ]

        # 1. Direct alias + suffix priority for XAG/USD
        for variant in (
            "XAGUSD",
            "SILVER",
            "XAGUSD.pro",
            "XAGUSD+",
            "XAGUSD.i",
            "XAGUSD_i",
            "XAGUSD-ECN",
            "XAG.raw",
        ):
            fake = _FakeResolveMt5({variant: SimpleNamespace(visible=False)})
            resolved = engine._resolve_mt5_symbol(fake, "XAG/USD")
            self.assertEqual(resolved, variant)
            self.assertIn((variant, True), fake.selected)

        # 2. Wildcard symbols_get loop iterates across *XAGUSD*, *SILVER*, and *XAG*
        fallback_fake = _FakeResolveMt5(
            direct_symbols={},
            wildcard_symbols=[
                SimpleNamespace(name="SILVER.r", trade_mode=0, visible=True),
                SimpleNamespace(name="SILVER.a", trade_mode=4, visible=False),
            ],
        )
        resolved_fb = engine._resolve_mt5_symbol(fallback_fake, "XAG/USD")
        self.assertEqual(resolved_fb, "SILVER.a")
        self.assertIn("*XAGUSD*", fallback_fake.queried_groups)
        self.assertIn("*SILVER*", fallback_fake.queried_groups)

        # 3. Canonicalization of broker XAG/Silver variants
        for raw_sym in (
            "SILVER",
            "SILVER.pro",
            "XAGUSD+",
            "XAGUSD.i",
            "XAGUSDm",
            "XAGUSD_i",
            "XAGUSD-STD",
            "XAGUSDc",
        ):
            self.assertEqual(engine._canonicalize_mt5_symbol(raw_sym), "XAG/USD")

        # 4. Alpaca ETF proxy mapping
        self.assertEqual(engine.ALPACA_ETF_PROXY_MAP.get("XAG/USD"), "SLV")

        # 5. collect_mt5_live_advisories probes XAG/USD during active Wednesday session
        class _FakeAdvMt5(_FakeResolveMt5):
            SYMBOL_TRADE_MODE_CLOSEONLY = 3

            def __init__(self, symbols_map, ticks_map):
                super().__init__(symbols_map)
                self._ticks = ticks_map

            def terminal_info(self):
                return SimpleNamespace(trade_allowed=True)

            def symbol_info_tick(self, sym):
                return self._ticks.get(sym)

        wed_utc = datetime(2026, 11, 18, 15, 0, tzinfo=timezone.utc)
        adv_mt5 = _FakeAdvMt5(
            symbols_map={
                "SILVER.pro": SimpleNamespace(
                    visible=True,
                    trade_mode=0,
                    swap_rollover3days=3,
                    swap_long=-2.0,
                    swap_short=0.5,
                ),
            },
            ticks_map={},
        )
        advisories = engine.collect_mt5_live_advisories(
            adv_mt5,
            SimpleNamespace(trade_allowed=True),
            broker_upper="ROBOFOREX_MT5",
            broker_label="RoboForex MT5",
            open_positions=[],
            now_utc=wed_utc,
        )
        halt = next(i for i in advisories if i["category"] == "SYMBOL_HALT")
        self.assertIn("XAG/USD", halt["affectedSymbols"])

    def test_v1_1_9_btcusd_priority_and_binance_guardrail(self):
        from types import SimpleNamespace

        # Strict guardrail: Binance Spot REST requires BTCUSDT
        self.assertEqual(engine.SYMBOL_MAP_BINANCE.get("BTC/USD"), "BTCUSDT")

        class _FakeBtcMt5:
            SYMBOL_TRADE_MODE_DISABLED = 0

            def __init__(self, available):
                self._available = dict(available)

            def symbol_info(self, sym):
                return self._available.get(sym)

            def symbol_select(self, sym, enable):
                return True

            def symbols_get(self, group=None):
                return []

        # When both BTCUSD* and BTCUSDT exist, strictly prioritize BTCUSD*
        for usd_sym in ("BTCUSD", "BTCUSD+", "BTCUSD.pro", "BTCUSDm"):
            mt5_both = _FakeBtcMt5(
                {
                    "BTCUSDT": SimpleNamespace(visible=True),
                    usd_sym: SimpleNamespace(visible=True),
                }
            )
            self.assertEqual(engine._resolve_mt5_symbol(mt5_both, "BTC/USD"), usd_sym)

        # Fallback to BTCUSDT only when no BTCUSD* variant is present
        mt5_usdt_only = _FakeBtcMt5({"BTCUSDT": SimpleNamespace(visible=True)})
        self.assertEqual(engine._resolve_mt5_symbol(mt5_usdt_only, "BTC/USD"), "BTCUSDT")

        # Canonicalizer maps BTCUSD, suffixed variants, and BTCUSDT -> BTC/USD
        for raw in ("BTCUSD", "BTCUSD.pro", "BTCUSD+", "BTCUSDT"):
            self.assertEqual(engine._canonicalize_mt5_symbol(raw), "BTC/USD")

    def test_v1_1_9_new_forex_majors_24_asset_basket_and_usdjpy_backtest(self):
        self.assertEqual(len(engine.ALL_AUTOPILOT_SYMBOLS), 27)
        self.assertEqual(len(set(engine.ALL_AUTOPILOT_SYMBOLS)), 27)
        new_pairs = ("USD/JPY", "USD/CHF", "AUD/USD", "NZD/USD")
        for sym in new_pairs:
            self.assertIn(sym, engine.FOREX_GOLD_24_5_BASKET)
            self.assertIn(sym, engine.ARGUS_TIER1_LIQUID_MAJORS)
            self.assertEqual(engine.COUNCIL_NODE_BY_SYMBOL.get(sym), "KAREN")
            self.assertIn(sym, engine.SMT_PEER_MAP)

        self.assertEqual(engine.SMT_PEER_MAP["USD/JPY"][0], "USD/CHF")
        self.assertEqual(engine.SMT_PEER_MAP["USD/CHF"][0], "USD/JPY")
        self.assertEqual(engine.SMT_PEER_MAP["AUD/USD"][0], "NZD/USD")
        self.assertEqual(engine.SMT_PEER_MAP["NZD/USD"][0], "AUD/USD")

        # Kraken public API gating: USD/JPY, USD/CHF, AUD/USD supported; NZD/USD gated out
        for supported_fx in ("USD/JPY", "USD/CHF", "AUD/USD"):
            self.assertIn(supported_fx, engine.KRAKEN_FX_METAL_MAP)
            self.assertIn(supported_fx, engine.PUBLIC_FREE_FX_GOLD_BASKET)
        self.assertNotIn("NZD/USD", engine.KRAKEN_FX_METAL_MAP)
        self.assertNotIn("NZD/USD", engine.PUBLIC_FREE_FX_GOLD_BASKET)

        # Broker shift gating: Alpaca excludes all 4 spot FX pairs; MT5 includes all 4
        wed_utc = datetime(2026, 11, 18, 15, 0, tzinfo=timezone.utc)
        alpaca_shift = engine.get_trading_shift_profile("ALPACA", now_utc=wed_utc)
        mt5_shift = engine.get_trading_shift_profile("ROBOFOREX_MT5", now_utc=wed_utc)
        for sym in new_pairs:
            self.assertNotIn(sym, alpaca_shift["scanBasket"])
            self.assertIn(sym, mt5_shift["scanBasket"])

        # Canonical normalization of broker suffixes for new pairs
        expected_canon = {
            "USDJPY": "USD/JPY",
            "USDJPYm": "USD/JPY",
            "USDCHF+": "USD/CHF",
            "USDCHFm": "USD/CHF",
            "AUDUSD.pro": "AUD/USD",
            "NZDUSD_i": "NZD/USD",
            "NZDUSD-ECN": "NZD/USD",
        }
        for raw_sym, canon in expected_canon.items():
            self.assertEqual(engine._canonicalize_mt5_symbol(raw_sym), canon)

        # Backtest specs for 3-digit USD/JPY vs 5-digit AUD/USD
        jpy_specs = engine._default_bt_symbol_specs("USD/JPY", ref_price=154.50)
        self.assertEqual(jpy_specs["point"], 0.001)
        self.assertEqual(jpy_specs["tickSize"], 0.001)
        self.assertEqual(jpy_specs["contractSize"], 100000.0)
        self.assertEqual(jpy_specs["tickValue"], round(100.0 / 154.50, 4))
        self.assertEqual(jpy_specs["defaultSpreadPoints"], 14)

        aud_specs = engine._default_bt_symbol_specs("AUD/USD", ref_price=0.66)
        self.assertEqual(aud_specs["point"], 0.00001)
        self.assertEqual(aud_specs["tickValue"], 1.0)
        self.assertEqual(aud_specs["defaultSpreadPoints"], 14)

        # Walk-forward backtest on synthetic 3-digit USD/JPY candles
        jpy_bars = []
        px = 151.000
        start_ts_ms = 1770000000000
        for idx in range(150):
            step = -0.0006 if idx % 4 == 1 else 0.0009
            o_p = round(px, 3)
            c_p = round(o_p * (1.0 + step), 3)
            jpy_bars.append([
                start_ts_ms + idx * 300000,
                f"{o_p:.3f}",
                f"{round(max(o_p, c_p) * 1.0005, 3):.3f}",
                f"{round(min(o_p, c_p) * 0.9995, 3):.3f}",
                f"{c_p:.3f}",
                "1600",
                14,
            ])
            px = c_p

        jpy_bt = engine.run_strategy_backtest(
            symbol="USD/JPY",
            strategy_preset="QUANT_V4_1H_15M",
            risk_pct=1.0,
            broker="ROBOFOREX_MT5",
            klines_override=jpy_bars,
        )
        self.assertTrue(jpy_bt["success"])
        self.assertEqual(jpy_bt["symbol"], "USD/JPY")
        self.assertIn("profitFactor", jpy_bt)
        self.assertIn("expectancyR", jpy_bt)
        self.assertIn("maxDrawdownPct", jpy_bt)

    def test_v1_2_0_curated_altcoin_universe_zero_duplicates_and_broker_routing(self):
        self.assertEqual(len(engine.ALL_AUTOPILOT_SYMBOLS), 27)
        self.assertEqual(len(set(engine.ALL_AUTOPILOT_SYMBOLS)), 27)
        self.assertEqual(engine.CRYPTO_MAJORS_BASKET, ["BTC/USD", "ETH/USD"])
        self.assertEqual(len(engine.ALTCOIN_TIER_BASKET), 11)
        self.assertEqual(len(set(engine.ALTCOIN_TIER_BASKET)), 11)

        # BTC/USD and ETH/USD must remain distinct from ALTCOIN_TIER_BASKET
        for maj in ("BTC/USD", "ETH/USD"):
            self.assertNotIn(maj, engine.ALTCOIN_TIER_BASKET)
            self.assertFalse(engine._is_altcoin_symbol(maj))

        for alt in ("SOL/USD", "BNB/USD", "XRP/USD", "DOGE/USD", "AVAX/USD", "LINK/USD", "SUI/USD", "ADA/USD", "AAVE/USD", "NEAR/USD", "TON/USD"):
            self.assertIn(alt, engine.ALTCOIN_TIER_BASKET)
            self.assertTrue(engine._is_altcoin_symbol(alt))
            self.assertEqual(engine.COUNCIL_NODE_BY_SYMBOL.get(alt), "VERONICA")
            self.assertIn(alt, engine.SMT_PEER_MAP)

        # Guardrail: Binance Spot REST mapping keeps BTCUSDT while mapping new altcoins cleanly
        self.assertEqual(engine.SYMBOL_MAP_BINANCE.get("BTC/USD"), "BTCUSDT")
        self.assertEqual(engine.SYMBOL_MAP_BINANCE.get("AAVE/USD"), "AAVEUSDT")
        self.assertEqual(engine.SYMBOL_MAP_BINANCE.get("NEAR/USD"), "NEARUSDT")
        self.assertEqual(engine.SYMBOL_MAP_BINANCE.get("TON/USD"), "TONUSDT")

        # MT5 canonicalization for new altcoin broker variants
        self.assertEqual(engine._canonicalize_mt5_symbol("AAVEUSDm"), "AAVE/USD")
        self.assertEqual(engine._canonicalize_mt5_symbol("NEARUSD.pro"), "NEAR/USD")
        self.assertEqual(engine._canonicalize_mt5_symbol("TONUSD+"), "TON/USD")

        # Alpaca Crypto allowlist vs unsupported altcoins
        self.assertTrue(engine.is_alpaca_crypto_supported("BTC/USD"))
        self.assertTrue(engine.is_alpaca_crypto_supported("SOL/USD"))
        self.assertTrue(engine.is_alpaca_crypto_supported("AAVE/USD"))
        for unsupported_alpaca in ("BNB/USD", "SUI/USD", "ADA/USD", "NEAR/USD", "TON/USD"):
            self.assertFalse(engine.is_alpaca_crypto_supported(unsupported_alpaca))

        # Kraken Spot shift routing: EUR supports all 13 crypto pairs; USDC supports 10 (locks SUI, AAVE, NEAR)
        wed_utc = datetime(2026, 11, 18, 15, 0, tzinfo=timezone.utc)
        prev_quote = os.environ.get("ARGUS_KRAKEN_QUOTE")
        try:
            os.environ["ARGUS_KRAKEN_QUOTE"] = "EUR"
            kr_eur_shift = engine.get_trading_shift_profile("KRAKEN_SPOT", now_utc=wed_utc)
            self.assertEqual(len(kr_eur_shift["scanBasket"]), 13)
            for fx_or_eq in ("EUR/USD", "XAU/USD", "NVDA", "SPY"):
                self.assertNotIn(fx_or_eq, kr_eur_shift["scanBasket"])
            for s in ("SUI/USD", "AAVE/USD", "NEAR/USD", "TON/USD"):
                self.assertIn(s, kr_eur_shift["scanBasket"])

            os.environ["ARGUS_KRAKEN_QUOTE"] = "USDC"
            kr_usdc_shift = engine.get_trading_shift_profile("KRAKEN_SPOT", now_utc=wed_utc)
            self.assertEqual(len(kr_usdc_shift["scanBasket"]), 10)
            self.assertIn("SOL/USD", kr_usdc_shift["scanBasket"])
            self.assertIn("TON/USD", kr_usdc_shift["scanBasket"])
            for locked_usdc in ("SUI/USD", "AAVE/USD", "NEAR/USD"):
                self.assertNotIn(locked_usdc, kr_usdc_shift["scanBasket"])
        finally:
            if prev_quote is None:
                os.environ.pop("ARGUS_KRAKEN_QUOTE", None)
            else:
                os.environ["ARGUS_KRAKEN_QUOTE"] = prev_quote

    def test_v1_2_0_kraken_spot_mica_quotes_trade_only_guard_and_precision_clamping(self):
        from unittest.mock import patch
        import base64

        # EU MiCA quote enforcement: EUR and USDC allowed; USDT strictly rejected
        self.assertEqual(engine.enforce_kraken_mica_quote("eur"), "EUR")
        self.assertEqual(engine.enforce_kraken_mica_quote("USDC"), "USDC")
        for forbidden_q in ("USDT", "USD", "GBP"):
            with self.assertRaises(ValueError):
                engine.enforce_kraken_mica_quote(forbidden_q)
        with self.assertRaises(ValueError):
            engine.enforce_kraken_mica_quote("EUR", pair_name="XBTUSDT")

        # Monotonic microsecond nonce & valid HMAC-SHA512 signature generation
        n1 = int(engine._next_kraken_nonce())
        n2 = int(engine._next_kraken_nonce())
        self.assertGreater(n2, n1)
        dummy_secret = base64.b64encode(b"0123456789abcdef0123456789abcdef").decode("ascii")
        sig, encoded = engine._kraken_sign_request(
            "/0/private/Balance", {"nonce": str(n2)}, dummy_secret
        )
        self.assertTrue(len(sig) > 20)
        self.assertIn(b"nonce=", encoded)

        # Mandatory Trade-Only API Key Permission Guard:
        # 1) HARD-REJECT if WithdrawStatus succeeds (error == []), meaning 'Withdraw Funds' is enabled!
        engine._KRAKEN_TRADE_ONLY_VERIFIED_CACHE.clear()
        with patch.object(
            engine,
            "kraken_private_request",
            return_value={"error": [], "result": []},
        ):
            with self.assertRaises(RuntimeError) as ctx_withdraw:
                engine.verify_kraken_trade_only_key("key-with-withdraw", dummy_secret, force_refresh=True)
            self.assertIn("KRAKEN_WITHDRAW_ENABLED", str(ctx_withdraw.exception))

        # 2) ALLOW when WithdrawStatus fails with EAPI:Invalid permissions AND Balance + OpenOrders succeed
        def _mock_trade_only_requests(_k, _s, uri_path, **_kwargs):
            if uri_path == "/0/private/WithdrawStatus":
                return {"error": ["EAPI:Invalid permissions"]}
            if uri_path == "/0/private/Balance":
                return {"error": [], "result": {"ZEUR": "1500.00", "SOL": "1.99480000"}}
            if uri_path == "/0/private/OpenOrders":
                return {"error": [], "result": {"open": {}}}
            raise AssertionError(f"Unexpected endpoint: {uri_path}")

        with patch.object(engine, "kraken_private_request", side_effect=_mock_trade_only_requests):
            verified = engine.verify_kraken_trade_only_key("key-trade-only", dummy_secret, force_refresh=True)
            self.assertTrue(verified["verifiedTradeOnly"])
            self.assertTrue(verified["withdrawPermissionDisabled"])
            self.assertEqual(
                engine._kraken_extract_quote_balance(verified["balances"], "EUR"),
                Decimal("1500.00"),
            )

        # Order precision clamping: lot_decimals, ordermin, costmin & fee-deducted sell balance clamping
        sol_meta = engine.kraken_get_pair_metadata("SOL/USD", "EUR")
        vol_tiny, _px_t, err_tiny = engine.clamp_kraken_order_volume_and_price(
            sol_meta, Decimal("0.01"), Decimal("140.556")
        )
        self.assertEqual(vol_tiny, Decimal("0"))
        self.assertIn("ordermin", err_tiny)

        # Closing sell order clamps 2.00000000 SOL down to 1.99480000 settled base balance
        vol_sell, px_sell, err_sell = engine.clamp_kraken_order_volume_and_price(
            sol_meta,
            Decimal("2.00000000"),
            Decimal("142.349"),
            is_close_sell=True,
            available_base_balance=Decimal("1.99480000"),
        )
        self.assertIsNone(err_sell)
        self.assertEqual(vol_sell, Decimal("1.99480000"))
        self.assertEqual(px_sell, Decimal("142.34"))

    def test_v1_2_0_liquidity_slippage_gate_atr_calibration_and_volume_catalyst(self):
        deep_asks = [[150.00, 12.0], [150.05, 15.0], [150.10, 20.0]]
        thin_asks = [[150.00, 1.0], [151.50, 2.0]]

        # 1) 24h volume below $50M -> LIQUIDITY_GATE_BLOCKED
        g_low_vol = engine.evaluate_altcoin_liquidity_and_slippage_gate(
            "SOL/USD", mid_price=150.0, spread_pct=0.06, asks=deep_asks,
            quote_vol_24h_usd=18_000_000.0, order_notional_usd=250.0, side="BUY",
        )
        self.assertFalse(g_low_vol["allowed"])
        self.assertEqual(g_low_vol["code"], "LIQUIDITY_GATE_BLOCKED")

        # 2) Tier-1 spread > 0.15% -> SPREAD_GATE_BLOCKED; Tier-2 allows up to 0.25%
        g_wide_t1 = engine.evaluate_altcoin_liquidity_and_slippage_gate(
            "SOL/USD", mid_price=150.0, spread_pct=0.19, asks=deep_asks,
            quote_vol_24h_usd=180_000_000.0, order_notional_usd=250.0, side="BUY",
        )
        self.assertFalse(g_wide_t1["allowed"])
        self.assertEqual(g_wide_t1["code"], "SPREAD_GATE_BLOCKED")

        g_ok_t2 = engine.evaluate_altcoin_liquidity_and_slippage_gate(
            "AAVE/USD", mid_price=150.0, spread_pct=0.21, asks=deep_asks,
            quote_vol_24h_usd=95_000_000.0, order_notional_usd=250.0, side="BUY",
        )
        self.assertTrue(g_ok_t2["allowed"])
        self.assertEqual(g_ok_t2["code"], "APPROVED")

        # 3) Insufficient L2 depth within 0.25% (< 5x notional) -> SLIPPAGE_DEPTH_BLOCKED
        g_thin = engine.evaluate_altcoin_liquidity_and_slippage_gate(
            "SOL/USD", mid_price=150.0, spread_pct=0.08, asks=thin_asks,
            quote_vol_24h_usd=250_000_000.0, order_notional_usd=250.0, side="BUY",
        )
        self.assertFalse(g_thin["allowed"])
        self.assertEqual(g_thin["code"], "SLIPPAGE_DEPTH_BLOCKED")

        # 4) 14-period ATR bracket calibration
        brackets = engine.compute_altcoin_atr_brackets(
            entry_price=100.0, side="BUY", atr_pct=0.90, round_trip_fee_pct=0.0052
        )
        self.assertLess(brackets["stopPrice"], 100.0)
        self.assertGreater(brackets["breakevenStopPrice"], 100.60)
        self.assertGreater(brackets["partialTpPrice"], 102.0)
        self.assertGreater(brackets["targetPrice"], brackets["partialTpPrice"])

        # 5) Zero-cost 3x relative volume-surge catalyst
        opens = [100.0] * 21
        highs = [100.5] * 20 + [103.0]
        lows = [99.8] * 20 + [100.0]
        closes = [100.1] * 20 + [102.7]
        vols_surge = [1000.0] * 20 + [3600.0]
        vols_flat = [1000.0] * 20 + [1200.0]

        cat_hit = engine.detect_volume_surge_catalyst(
            opens, highs, lows, closes, vols_surge, imbalance_pct=14.0, cvd_delta=250.0
        )
        self.assertTrue(cat_hit["detected"])
        self.assertEqual(cat_hit["tag"], "VOLUME_SURGE_3X_BUY")
        self.assertGreaterEqual(cat_hit["relVolume"], 3.0)

        cat_none = engine.detect_volume_surge_catalyst(
            opens, highs, lows, closes, vols_flat, imbalance_pct=14.0, cvd_delta=250.0
        )
        self.assertFalse(cat_none["detected"])
        self.assertEqual(cat_none["tag"], "NONE")

    def test_v1_2_0_multistage_altcoin_exits_and_isolated_altcoin_risk_pool(self):
        # Stage 1 (+1.5R): Splittable position triggers 50% PARTIAL_TP + breakeven-plus-fee stop
        st1_split = engine.evaluate_altcoin_multistage_exit(
            entry_price=100.0,
            current_price=102.60,
            peak_price=102.60,
            side="BUY",
            initial_sl_price=98.50,
            current_sl_price=98.50,
            atr_pct=0.80,
            hold_seconds=300,
            partial_tp_done=False,
            quantity=1.00,
            min_order_qty=0.05,
        )
        self.assertEqual(st1_split["action"], "PARTIAL_EXIT")
        self.assertEqual(st1_split["reason"], "PARTIAL_TP")
        self.assertEqual(st1_split["closeFraction"], 0.5)
        self.assertTrue(st1_split["breakevenArmed"])
        self.assertGreater(st1_split["newStopPrice"], 100.60)

        # Stage 1 edge case: Position below 2x min_order_qty skips split cleanly and locks BE+trail
        st1_nosplit = engine.evaluate_altcoin_multistage_exit(
            entry_price=100.0,
            current_price=102.60,
            peak_price=102.60,
            side="BUY",
            initial_sl_price=98.50,
            current_sl_price=98.50,
            atr_pct=0.80,
            hold_seconds=300,
            partial_tp_done=False,
            quantity=0.06,
            min_order_qty=0.05,
        )
        self.assertEqual(st1_nosplit["action"], "HOLD")
        self.assertTrue(st1_nosplit["breakevenArmed"])
        self.assertGreater(st1_nosplit["newStopPrice"], 100.60)

        # Stage 3: Runner hits ATR trailing stop after peaking at +2.6R -> FULL_EXIT (TRAIL_STOP)
        st3_trail = engine.evaluate_altcoin_multistage_exit(
            entry_price=100.0,
            current_price=102.70,
            peak_price=104.00,
            side="BUY",
            initial_sl_price=98.50,
            current_sl_price=100.70,
            atr_pct=0.80,
            hold_seconds=900,
            partial_tp_done=True,
            quantity=0.50,
            min_order_qty=0.05,
        )
        self.assertEqual(st3_trail["action"], "FULL_EXIT")
        self.assertEqual(st3_trail["reason"], "TRAIL_STOP")

        # Stage 4: Stagnant trade >= 60m (< +0.5R) with decayed momentum -> FULL_EXIT (TIME_STOP)
        st4_time = engine.evaluate_altcoin_multistage_exit(
            entry_price=100.0,
            current_price=100.15,
            peak_price=100.40,
            side="BUY",
            initial_sl_price=98.50,
            current_sl_price=98.50,
            atr_pct=0.80,
            hold_seconds=3700,
            partial_tp_done=False,
            quantity=1.00,
            min_order_qty=0.05,
            momentum_decayed=True,
            time_stop_seconds=3600,
        )
        self.assertEqual(st4_time["action"], "FULL_EXIT")
        self.assertEqual(st4_time["reason"], "TIME_STOP")

        # Initial stop breached before +1.5R -> FULL_EXIT (HARD_SL)
        hard_sl = engine.evaluate_altcoin_multistage_exit(
            entry_price=100.0,
            current_price=98.40,
            peak_price=100.30,
            side="BUY",
            initial_sl_price=98.50,
            current_sl_price=98.50,
            atr_pct=0.80,
            hold_seconds=240,
            partial_tp_done=False,
        )
        self.assertEqual(hard_sl["action"], "FULL_EXIT")
        self.assertEqual(hard_sl["reason"], "HARD_SL")

        # Isolated Altcoin Risk Pool defaults (maxAltcoinPositions=2, altcoinMaxRiskPct=0.75%)
        with tempfile.TemporaryDirectory() as tmp_dir:
            prev_dir = os.environ.get("ARGUS_STATE_DIR")
            try:
                os.environ["ARGUS_STATE_DIR"] = tmp_dir
                pool_limits = engine.get_effective_altcoin_pool_limits(
                    "KRAKEN_SPOT", "PAPER", base_risk_pct=1.25
                )
                self.assertEqual(pool_limits["maxAltcoinPositions"], 2)
                self.assertAlmostEqual(pool_limits["altcoinMaxRiskPct"], 0.75)
                self.assertAlmostEqual(pool_limits["effectiveAltcoinRiskPct"], 0.75)
                self.assertEqual(pool_limits["timeStopSeconds"], 3600)
            finally:
                if prev_dir is None:
                    os.environ.pop("ARGUS_STATE_DIR", None)
                else:
                    os.environ["ARGUS_STATE_DIR"] = prev_dir

    def test_v1_2_1_mt5_empty_credentials_never_call_bare_initialize(self):
        import types
        from unittest import mock

        init_calls = []

        fake_mt5 = types.ModuleType("MetaTrader5")
        fake_mt5.initialize = lambda *args, **kwargs: init_calls.append((args, kwargs)) or True
        fake_mt5.shutdown = lambda: None
        fake_mt5.terminal_info = lambda: None

        saved_session = dict(engine._ACTIVE_MT5_SESSION_CREDS)
        engine._MT5_RATES_CACHE.clear()
        try:
            engine._ACTIVE_MT5_SESSION_CREDS.clear()
            with (
                mock.patch.dict(sys.modules, {"MetaTrader5": fake_mt5}),
                mock.patch.dict(
                    os.environ,
                    {
                        "ARGUS_BROKER": "ROBOFOREX_MT5",
                        "MT5_LOGIN": "",
                        "MT5_PASSWORD": "",
                        "MT5_SERVER": "",
                    },
                    clear=False,
                ),
            ):
                res_robo = engine._mt5_fetch_live_rates_and_tick(
                    "EUR/USD", interval="15m", count=50, _allow_in_unittest=True
                )
                self.assertEqual(res_robo, ([], 0.0, 0.0, 0.0))
                self.assertEqual(init_calls, [])

            with (
                mock.patch.dict(sys.modules, {"MetaTrader5": fake_mt5}),
                mock.patch.dict(
                    os.environ,
                    {
                        "ARGUS_BROKER": "VANTAGE_MT5",
                        "MT5_LOGIN": "",
                        "MT5_PASSWORD": "",
                        "MT5_SERVER": "",
                    },
                    clear=False,
                ),
            ):
                res_vantage = engine._mt5_fetch_live_rates_and_tick(
                    "XAU/USD", interval="5m", count=50, _allow_in_unittest=True
                )
                self.assertEqual(res_vantage, ([], 0.0, 0.0, 0.0))
                self.assertEqual(init_calls, [])
        finally:
            engine._ACTIVE_MT5_SESSION_CREDS.clear()
            engine._ACTIVE_MT5_SESSION_CREDS.update(saved_session)

    def test_v1_2_1_vantage_mt5_labels_and_messages_never_leak_roboforex(self):
        vantage_meta = engine.MT5_BROKER_REGISTRY["VANTAGE_MT5"]
        self.assertEqual(vantage_meta["label"], "Vantage Markets MT5")
        self.assertNotIn("roboforex", vantage_meta["label"].lower())

        with self.assertRaises(RuntimeError) as ctx_missing:
            engine.mt5_connect_and_inspect(
                {"login": "", "password": "", "server": ""},
                account_mode="PAPER",
                broker="VANTAGE_MT5",
            )
        self.assertIn("Vantage Markets MT5", str(ctx_missing.exception))
        self.assertNotIn("roboforex", str(ctx_missing.exception).lower())

        state = {
            "balance_usd": 10000.0,
            "weekly_net_profit_usd": 0.0,
            "wins": 0,
            "losses": 0,
            "active_positions": [],
            "ledger": [],
            "cooldown_until_by_symbol": {},
        }
        from unittest import mock

        with (
            mock.patch.dict(os.environ, {"ARGUS_BROKER": "VANTAGE_MT5"}, clear=False),
            mock.patch.object(
                engine,
                "mt5_execute_market_order",
                return_value=({"ticket": 88421, "price": 2650.25}, None),
            ),
        ):
            ok, msg = engine.execute_trade_entry(
                state,
                {
                    "symbol": "XAU/USD",
                    "signal": "BUY",
                    "midPrice": 2650.0,
                    "imbalancePct": 15.0,
                    "cvdDelta": 120.0,
                },
                force_side="BUY",
                mt5_creds={
                    "login": "59396428",
                    "password": "secret",
                    "server": "VantageInternational-Demo",
                },
                manual_override=True,
            )
        self.assertTrue(ok)
        self.assertIn("VANTAGE_MT5_ECN", msg)
        self.assertNotIn("roboforex", msg.lower())
        self.assertEqual(state["active_positions"][0]["venue"], "VANTAGE_MT5_ECN")

    def test_v1_2_1_settle_high_water_mark_kraken_spot_mt5_and_alpaca_real(self):
        import time
        from unittest import mock

        with tempfile.TemporaryDirectory() as tmpdir:
            old_state = engine.STATE_FILE
            old_ledger = engine.ORDER_LEDGER_FILE
            old_kr_meta = os.environ.get("ARGUS_KRAKEN_META_FILE")
            old_alp_meta = os.environ.get("ARGUS_ALPACA_META_FILE")
            old_mt5_meta = os.environ.get("ARGUS_MT5_META_FILE")

            engine.STATE_FILE = os.path.join(tmpdir, "state.json")
            engine.ORDER_LEDGER_FILE = os.path.join(tmpdir, "ledger.sqlite3")
            os.environ["ARGUS_KRAKEN_META_FILE"] = os.path.join(tmpdir, "kraken_meta.json")
            os.environ["ARGUS_ALPACA_META_FILE"] = os.path.join(tmpdir, "alpaca_meta.json")
            os.environ["ARGUS_MT5_META_FILE"] = os.path.join(tmpdir, "mt5_meta.json")
            try:
                # 1. Kraken Spot REAL HWM settlement + EUR 15% fee accounting
                kr_meta = engine.load_kraken_runtime_meta()
                kr_meta["quoteCurrency"] = "EUR"
                kr_meta["closedLedger"] = [
                    {
                        "id": "KRK-1",
                        "record_type": "CLOSED_POSITION",
                        "symbol": "BTC/USD",
                        "pl_usd": 200.00,
                        "closed_epoch": time.time() - 60,
                    }
                ]
                engine.save_kraken_runtime_meta(kr_meta)

                with mock.patch.object(
                    engine,
                    "verify_kraken_trade_only_key",
                    return_value={
                        "verifiedTradeOnly": True,
                        "withdrawPermissionDisabled": True,
                        "balances": {"ZEUR": "1200.00"},
                        "openOrders": {},
                    },
                ):
                    pre_snap = engine.kraken_connect_and_inspect(
                        {"apiKey": "KRKKEY1234", "secretKey": "c2VjcmV0", "quoteCurrency": "EUR"},
                        account_mode="REAL",
                    )
                    self.assertEqual(pre_snap["account"]["billableProfitUsd"], 200.00)
                    self.assertEqual(pre_snap["account"]["platformFee15Eur"], 30.00)

                    kr_settle = engine.settle_high_water_mark("KRAKEN_SPOT", "REAL", 200.00)
                    self.assertTrue(kr_settle["success"])
                    self.assertEqual(kr_settle["broker"], "KRAKEN_SPOT")
                    self.assertEqual(kr_settle["settledHighWaterMark"], 200.00)

                    # Lower subsequent profit never regresses Kraken HWM
                    kr_no_regress = engine.settle_high_water_mark("KRAKEN_SPOT", "REAL", 95.00)
                    self.assertEqual(kr_no_regress["settledHighWaterMark"], 200.00)

                    post_snap = engine.kraken_connect_and_inspect(
                        {"apiKey": "KRKKEY1234", "secretKey": "c2VjcmV0", "quoteCurrency": "EUR"},
                        account_mode="REAL",
                    )
                    self.assertEqual(post_snap["account"]["settledHighWaterMark"], 200.00)
                    self.assertEqual(post_snap["account"]["billableProfitUsd"], 0.0)
                    self.assertEqual(post_snap["account"]["platformFee15Eur"], 0.0)

                # 2. MT5 REAL HWM settlement
                mt5_settle = engine.settle_high_water_mark("VANTAGE_MT5", "REAL", 450.50)
                self.assertTrue(mt5_settle["success"])
                self.assertEqual(mt5_settle["settledHighWaterMark"], 450.50)

                # 3. Alpaca REAL HWM settlement
                alp_settle = engine.settle_high_water_mark("ALPACA", "REAL", 520.00)
                self.assertTrue(alp_settle["success"])
                self.assertEqual(alp_settle["settledHighWaterMark"], 520.00)
                self.assertEqual(alp_settle["settledHighWaterMarkUsd"], "520.00")
            finally:
                engine.STATE_FILE = old_state
                engine.ORDER_LEDGER_FILE = old_ledger
                for env_k, prev_v in (
                    ("ARGUS_KRAKEN_META_FILE", old_kr_meta),
                    ("ARGUS_ALPACA_META_FILE", old_alp_meta),
                    ("ARGUS_MT5_META_FILE", old_mt5_meta),
                ):
                    if prev_v is None:
                        os.environ.pop(env_k, None)
                    else:
                        os.environ[env_k] = prev_v


class ArgusV840StrategyStudioAndBacktesterTests(unittest.TestCase):
    """v8.4.0 pre-release regression tests for Strategy Studio, Unified Sizing, 4-Bucket Exits, Symmetric BUY/SELL, and Chart Overlay Decoupling."""

    @staticmethod
    def _build_trend_bars(start_px=2000.0, count=140, step_pct=0.0012, spread_pts=18):
        base_ts = 1704067200000  # 2024-01-01T00:00:00Z
        bars = []
        px = float(start_px)
        for i in range(count):
            open_px = px
            # Alternating 2-bar staircase (RS ~ 1.82 -> RSI ~ 64.5 up / ~35.5 down)
            drift = (step_pct if (i % 2 == 0) else (-step_pct * 0.55))
            close_px = max(1.0, open_px * (1.0 + drift))
            high_px = max(open_px, close_px) * 1.0015
            low_px = min(open_px, close_px) * 0.9985
            bars.append([
                base_ts + (i * 300000),
                f"{open_px:.4f}",
                f"{high_px:.4f}",
                f"{low_px:.4f}",
                f"{close_px:.4f}",
                "1500",
                spread_pts,
            ])
            px = close_px
        return bars

    def test_v8_4_0_fixed_currency_risk_and_risk_pct_sizing_no_silent_fixed_lot_override(self):
        old_reinvest = os.environ.get("ARGUS_REINVEST_MODE")
        old_fixed_lot = os.environ.get("ARGUS_FIXED_LOT_SIZE")
        try:
            # Simulate stale FIXED_LOT env to prove CUSTOM_MANUAL sizingMode is never hijacked
            os.environ["ARGUS_REINVEST_MODE"] = "FIXED_LOT"
            os.environ["ARGUS_FIXED_LOT_SIZE"] = "0.50"

            bars = self._build_trend_bars(start_px=2000.0, count=200, step_pct=0.0035, spread_pts=15)
            pine_fixed_ccy = {
                "enabled": True,
                "strategyPreset": "CUSTOM_MANUAL",
                "tradeDirection": "BUY_ONLY",
                "sizingMode": "FIXED_CURRENCY_RISK",
                "fixedRiskCurrency": 50.0,
                "manualLotSize": 0.50,
                "riskPctPerTrade": 1.0,
                "emaFast": 5,
                "emaSlow": 15,
                "rsiLength": 14,
                "rsiBuyMax": 85.0,
                "rsiSellMin": 20.0,
                "minConviction": 35.0,
                "stopLossPct": 0.60,
                "takeProfitPct": 1.20,
                "trailingEnabled": False,
                "chopFilter": False,
            }
            res_ccy = engine.run_strategy_backtest(
                symbol="XAU/USD",
                strategy_preset="CUSTOM_MANUAL",
                broker="ROBOFOREX_MT5",
                klines_override=bars,
                pine_config_override=pine_fixed_ccy,
            )
            self.assertTrue(res_ccy["success"])
            self.assertEqual(res_ccy["sizingModeUsed"], "FIXED_CURRENCY_RISK")
            self.assertEqual(res_ccy["fixedRiskCurrencyUsed"], 50.0)
            self.assertFalse(res_ccy["trailingEnabled"])
            self.assertGreaterEqual(res_ccy["totalTrades"], 1)

            first_trade = res_ccy["allTrades"][0]
            self.assertIn("risk_amount", first_trade)
            self.assertIn("pnl_currency", first_trade)
            self.assertIn("r_multiple", first_trade)
            self.assertIn("exit_reason", first_trade)
            # 0.50 lot of XAU/USD (100 oz = 50 oz) with 0.60% SL at $2000 would be ~$600 risk!
            # Fixed $50 risk must size around ~0.04 lots (~$48-$50 risk), NEVER $600.
            self.assertLessEqual(first_trade["risk_amount"], 62.5)
            self.assertGreaterEqual(first_trade["risk_amount"], 20.0)

            # Verify RISK_PCT_EQUITY keeps 1R proportional to 1% of $10,000 equity (~$100)
            pine_pct = {
                **pine_fixed_ccy,
                "sizingMode": "RISK_PCT_EQUITY",
                "riskPctPerTrade": 1.0,
            }
            res_pct = engine.run_strategy_backtest(
                symbol="XAU/USD",
                strategy_preset="CUSTOM_MANUAL",
                broker="ROBOFOREX_MT5",
                klines_override=bars,
                pine_config_override=pine_pct,
            )
            self.assertTrue(res_pct["success"])
            self.assertEqual(res_pct["sizingModeUsed"], "RISK_PCT_EQUITY")
            self.assertGreaterEqual(res_pct["totalTrades"], 1)
            pct_trade = res_pct["allTrades"][0]
            self.assertLessEqual(pct_trade["risk_amount"], 125.0)
            self.assertGreater(pct_trade["risk_amount"], first_trade["risk_amount"])
        finally:
            if old_reinvest is None:
                os.environ.pop("ARGUS_REINVEST_MODE", None)
            else:
                os.environ["ARGUS_REINVEST_MODE"] = old_reinvest
            if old_fixed_lot is None:
                os.environ.pop("ARGUS_FIXED_LOT_SIZE", None)
            else:
                os.environ["ARGUS_FIXED_LOT_SIZE"] = old_fixed_lot

    def test_v8_4_0_exit_classification_trailing_toggle_and_provenance_cost_audit(self):
        # 1. Direct 4-bucket classification assertions
        self.assertEqual(engine.classify_backtest_exit("TAKE_PROFIT_TARGET", 1.85), "TP")
        self.assertEqual(engine.classify_backtest_exit("GAP_TAKE_PROFIT", 2.10), "TP")
        self.assertEqual(engine.classify_backtest_exit("TRAILING_STOP_HIT", 0.55), "TRAIL")
        self.assertEqual(engine.classify_backtest_exit("TRAILING_STOP_HIT", 0.04), "BE")
        self.assertEqual(engine.classify_backtest_exit("TRAILING_STOP_HIT", -0.06), "BE")
        self.assertEqual(engine.classify_backtest_exit("INITIAL_STOP_LOSS", -1.02), "SL")

        # 2. Construct bars that rally modestly (+0.65%) then reverse (-1.4%):
        #    - With trailing OFF and TP=2.5% / SL=0.8%, trade hits fixed SL (0 trailWins / 0 BE).
        #    - With trailing ON (activate at 0.4R, trail 0.15%), trailing stop locks before full SL.
        base_ts = 1704067200000
        bars = []
        px = 100.0
        for i in range(130):
            if i < 70:
                drift = 0.0012 if (i % 3 != 1) else -0.0004
            elif i < 76:
                drift = 0.0010
            elif i < 92:
                drift = -0.0022
            else:
                drift = 0.0002
            o_px = px
            c_px = max(10.0, o_px * (1.0 + drift))
            h_px = max(o_px, c_px) * 1.0008
            l_px = min(o_px, c_px) * 0.9992
            bars.append([
                base_ts + (i * 300000),
                f"{o_px:.4f}",
                f"{h_px:.4f}",
                f"{l_px:.4f}",
                f"{c_px:.4f}",
                "1200",
                12,
            ])
            px = c_px

        base_cfg = {
            "enabled": True,
            "strategyPreset": "CUSTOM_MANUAL",
            "tradeDirection": "BUY_ONLY",
            "sizingMode": "RISK_PCT_EQUITY",
            "riskPctPerTrade": 1.0,
            "emaFast": 5,
            "emaSlow": 14,
            "rsiLength": 14,
            "rsiBuyMax": 85.0,
            "rsiSellMin": 20.0,
            "minConviction": 35.0,
            "stopLossPct": 0.80,
            "takeProfitPct": 2.50,
            "chopFilter": False,
        }
        res_off = engine.run_strategy_backtest(
            symbol="BTC/USD",
            strategy_preset="CUSTOM_MANUAL",
            broker="ROBOFOREX_MT5",
            klines_override=bars,
            pine_config_override={**base_cfg, "trailingEnabled": False},
        )
        res_on = engine.run_strategy_backtest(
            symbol="BTC/USD",
            strategy_preset="CUSTOM_MANUAL",
            broker="ROBOFOREX_MT5",
            klines_override=bars,
            pine_config_override={
                **base_cfg,
                "trailingEnabled": True,
                "trailingActivationR": 0.25,
                "trailingDistancePct": 0.12,
            },
        )
        self.assertTrue(res_off["success"])
        self.assertTrue(res_on["success"])
        self.assertTrue(res_off["isSyntheticFallback"])
        self.assertIn("SYNTHETIC", res_off["historySource"])
        self.assertGreater(res_off["avgSpreadPoints"], 0)
        self.assertGreater(res_off["avgSpreadBps"], 0)
        self.assertTrue(bool(res_off["commissionModel"]))
        self.assertEqual(res_off["trailWins"], 0)
        self.assertEqual(
            res_off["totalTrades"],
            res_off["tpWins"] + res_off["trailWins"] + res_off["breakevenCount"] + res_off["slLosses"],
        )
        self.assertEqual(
            res_on["totalTrades"],
            res_on["tpWins"] + res_on["trailWins"] + res_on["breakevenCount"] + res_on["slLosses"],
        )
        # Strict accounting: breakeven scratches are NEVER counted inside wins
        self.assertEqual(res_on["wins"], res_on["tpWins"] + res_on["trailWins"])
        self.assertNotEqual(res_off["netReturnR"], res_on["netReturnR"])

    def test_v8_4_0_symmetric_buy_sell_custom_manual_and_rsi_bounds(self):
        up_bars = self._build_trend_bars(start_px=100.0, count=80, step_pct=0.0020)
        down_bars = self._build_trend_bars(start_px=100.0, count=80, step_pct=-0.0020)
        up_closes = [float(r[4]) for r in up_bars]
        down_closes = [float(r[4]) for r in down_bars]

        # Uptrend checks
        eval_up_both = engine.evaluate_custom_manual_strategy(
            up_closes,
            {"tradeDirection": "BOTH", "emaFast": 6, "emaSlow": 18, "rsiBuyMax": 80.0, "rsiSellMin": 30.0, "chopFilter": False},
            conviction_score=75.0,
            allow_chop_gate=False,
        )
        self.assertEqual(eval_up_both["signal"], "BUY")

        eval_up_sell_only = engine.evaluate_custom_manual_strategy(
            up_closes,
            {"tradeDirection": "SELL_ONLY", "emaFast": 6, "emaSlow": 18, "rsiBuyMax": 80.0, "rsiSellMin": 30.0, "chopFilter": False},
            conviction_score=75.0,
            allow_chop_gate=False,
        )
        self.assertEqual(eval_up_sell_only["signal"], "WAIT")

        eval_up_rsi_blocked = engine.evaluate_custom_manual_strategy(
            up_closes,
            {"tradeDirection": "BUY_ONLY", "emaFast": 6, "emaSlow": 18, "rsiBuyMax": 50.0, "rsiSellMin": 30.0, "chopFilter": False},
            conviction_score=75.0,
            allow_chop_gate=False,
        )
        self.assertEqual(eval_up_rsi_blocked["signal"], "WAIT")

        # Downtrend symmetric SELL checks
        eval_dn_both = engine.evaluate_custom_manual_strategy(
            down_closes,
            {"tradeDirection": "BOTH", "emaFast": 6, "emaSlow": 18, "rsiBuyMax": 70.0, "rsiSellMin": 20.0, "chopFilter": False},
            conviction_score=75.0,
            allow_chop_gate=False,
        )
        self.assertEqual(eval_dn_both["signal"], "SELL")

        eval_dn_buy_only = engine.evaluate_custom_manual_strategy(
            down_closes,
            {"tradeDirection": "BUY_ONLY", "emaFast": 6, "emaSlow": 18, "rsiBuyMax": 70.0, "rsiSellMin": 20.0, "chopFilter": False},
            conviction_score=75.0,
            allow_chop_gate=False,
        )
        self.assertEqual(eval_dn_buy_only["signal"], "WAIT")

        eval_dn_rsi_blocked = engine.evaluate_custom_manual_strategy(
            down_closes,
            {"tradeDirection": "SELL_ONLY", "emaFast": 6, "emaSlow": 18, "rsiBuyMax": 70.0, "rsiSellMin": 50.0, "chopFilter": False},
            conviction_score=75.0,
            allow_chop_gate=False,
        )
        self.assertEqual(eval_dn_rsi_blocked["signal"], "WAIT")

        # Out-of-range RSI bounds clamping (10-95 for BUY ceiling, 5-90 for SELL floor)
        eval_clamped = engine.evaluate_custom_manual_strategy(
            up_closes,
            {"tradeDirection": "BOTH", "rsiBuyMax": 999.0, "rsiSellMin": -25.0, "chopFilter": False},
            conviction_score=75.0,
            allow_chop_gate=False,
        )
        self.assertEqual(eval_clamped["rsiBuyMax"], 95.0)
        self.assertEqual(eval_clamped["rsiSellMin"], 5.0)

    def test_v8_4_0_chart_visual_overlays_decoupled_from_execution_and_backtester(self):
        bars = self._build_trend_bars(start_px=150.0, count=150, step_pct=0.0016, spread_pts=10)
        closes = [float(r[4]) for r in bars]

        clean_pine = {
            "enabled": True,
            "strategyPreset": "CUSTOM_MANUAL",
            "tradeDirection": "BOTH",
            "sizingMode": "FIXED_CURRENCY_RISK",
            "fixedRiskCurrency": 40.0,
            "emaFast": 7,
            "emaSlow": 19,
            "rsiLength": 14,
            "rsiBuyMax": 78.0,
            "rsiSellMin": 25.0,
            "minConviction": 40.0,
            "stopLossPct": 0.70,
            "takeProfitPct": 1.40,
            "trailingEnabled": False,
            "chopFilter": False,
        }
        noisy_overlay_pine = {
            **clean_pine,
            "chartVisualOverlays": ["RSI", "EMA", "MACD", "BB", "VWAP", "ICHIMOKU", "STOCH"],
            "tvIndicators": ["MACD", "ICHIMOKU"],
            "scriptText": "//@version=5\nstrategy('ARBITRARY_IGNORED_TEXT')\nif (true)\n    strategy.entry('FAKE', strategy.short)",
        }

        live_a = engine.evaluate_custom_manual_strategy(closes, clean_pine, conviction_score=72.0, allow_chop_gate=False)
        live_b = engine.evaluate_custom_manual_strategy(closes, noisy_overlay_pine, conviction_score=72.0, allow_chop_gate=False)
        self.assertEqual(live_a, live_b)

        bt_a = engine.run_strategy_backtest(
            symbol="BTC/USD",
            strategy_preset="CUSTOM_MANUAL",
            broker="ROBOFOREX_MT5",
            klines_override=bars,
            pine_config_override=clean_pine,
        )
        bt_b = engine.run_strategy_backtest(
            symbol="BTC/USD",
            strategy_preset="CUSTOM_MANUAL",
            broker="ROBOFOREX_MT5",
            klines_override=bars,
            pine_config_override=noisy_overlay_pine,
        )
        self.assertEqual(bt_a["totalTrades"], bt_b["totalTrades"])
        self.assertEqual(bt_a["netReturnR"], bt_b["netReturnR"])
        self.assertEqual(bt_a["netReturnCurrency"], bt_b["netReturnCurrency"])
        self.assertEqual(bt_a["allTrades"], bt_b["allTrades"])

    def test_v8_4_0_custom_manual_live_execution_never_falls_back_to_presets_1_to_4(self):
        from decimal import Decimal

        up_bars = self._build_trend_bars(start_px=100.0, count=90, step_pct=0.0020)
        opens = [float(r[1]) for r in up_bars]
        highs = [float(r[2]) for r in up_bars]
        lows = [float(r[3]) for r in up_bars]
        closes = [float(r[4]) for r in up_bars]
        volumes = [float(r[5]) for r in up_bars]

        custom_sell_only = {
            "enabled": True,
            "strategyPreset": "CUSTOM_MANUAL",
            "tradeDirection": "SELL_ONLY",
            "sizingMode": "FIXED_CURRENCY_RISK",
            "fixedRiskCurrency": 45.0,
            "emaFast": 6,
            "emaSlow": 18,
            "rsiLength": 14,
            "rsiBuyMax": 80.0,
            "rsiSellMin": 30.0,
            "minConviction": 48.0,
            "stopLossPct": 0.60,
            "takeProfitPct": 1.40,
            "trailingEnabled": False,
            "chopFilter": False,
        }
        custom_buy_only = {
            **custom_sell_only,
            "tradeDirection": "BUY_ONLY",
        }
        preset1_cfg = {
            **custom_buy_only,
            "strategyPreset": "QUANT_V4_1H_15M",
        }

        # 1. Strategy fingerprint changes on preset or custom-rule mutation (invalidates 120s signal cache)
        fp_sell = engine._get_pine_strategy_fingerprint(custom_sell_only)
        fp_buy = engine._get_pine_strategy_fingerprint(custom_buy_only)
        fp_p1 = engine._get_pine_strategy_fingerprint(preset1_cfg)
        self.assertNotEqual(fp_sell, fp_buy)
        self.assertNotEqual(fp_buy, fp_p1)

        # 2. Execution profile honors CUSTOM_MANUAL across MT5, Kraken Spot & Alpaca (including altcoins)
        with mock.patch.dict(os.environ, {"ARGUS_PINE_CONFIG": json.dumps(custom_buy_only)}):
            self.assertEqual(engine.get_active_strategy_id(), "CUSTOM_MANUAL")
            for brk, sym in (
                ("ROBOFOREX_MT5", "BTC/USD"),
                ("ROBOFOREX_MT5", "SOL/USD"),
                ("ROBOFOREX_MT5", "XAU/USD"),
                ("KRAKEN_SPOT", "SOL/USD"),
                ("ALPACA", "BTC/USD"),
            ):
                prof = engine.get_broker_execution_profile(brk, sym)
                self.assertEqual(prof["strategy"], "CUSTOM_MANUAL")
                self.assertEqual(prof["stopLossPct"], Decimal("0.0060"))
                self.assertEqual(prof["takeProfitPct"], Decimal("0.0140"))
                self.assertFalse(prof["trailingEnabled"])

        # Confirm Preset 1 ignores custom SL/TP sliders when QUANT_V4_1H_15M is active
        with mock.patch.dict(os.environ, {"ARGUS_PINE_CONFIG": json.dumps(preset1_cfg)}):
            self.assertEqual(engine.get_active_strategy_id(), "QUANT_V4_1H_15M")
            p1_prof = engine.get_broker_execution_profile("ROBOFOREX_MT5", "BTC/USD")
            self.assertNotEqual(p1_prof["strategy"], "CUSTOM_MANUAL")
            self.assertEqual(p1_prof["strategy"], "ARGUS_QUANT_V3")
            self.assertNotEqual(p1_prof["stopLossPct"], Decimal("0.0060"))

        # 3. Live _enrich_with_5node_council_and_ml isolation:
        #    Strong bullish Preset 1-4 L2/regime inputs MUST NOT trigger BUY when CUSTOM_MANUAL is SELL_ONLY,
        #    and low Walk-Forward ML prob (0.15) MUST NOT veto BUY when CUSTOM_MANUAL is BUY_ONLY.
        bullish_base_l2 = {
            "symbol": "BTC/USD",
            "midPrice": closes[-1],
            "spreadPct": 0.02,
            "imbalancePct": 28.0,
            "cvdDelta": 125.0,
            "takerBuyRatio": 0.72,
            "signal": "BUY",
            "convictionScore": 84.0,
            "quantRegime": {
                "bullishTrend": True,
                "bearishTrend": False,
                "rsi14": 58.0,
                "rangePos24h": 0.55,
                "extAboveEma9Pct": 0.10,
                "roc3Pct": 0.25,
                "atrPct": 0.45,
            },
        }
        fake_ict = {
            "smt_divergence": "BULLISH_SMT",
            "liquidity_sweep": "BULLISH_SSL_SWEEP",
            "fvg_state": "BULLISH_FVG",
            "ict_smt_bonus": 10.0,
            "paxg_gold_l2": None,
        }
        fake_weights = {"ta": 0.30, "ml": 0.30, "smt_ict": 0.20, "vol_bubble": 0.20}

        with (
            mock.patch.object(
                engine,
                "_get_cached_klines_for_symbol",
                return_value=(opens, highs, lows, closes, volumes),
            ),
            mock.patch.object(
                engine,
                "_run_walk_forward_ml_klines",
                return_value=(0.15, 0.56, 1.8),
            ),
            mock.patch.object(
                engine,
                "_detect_ict_smt_and_gold_triangulation",
                return_value=fake_ict,
            ),
            mock.patch.object(
                engine,
                "_load_and_update_evolution_weights",
                return_value=fake_weights,
            ),
        ):
            with mock.patch.dict(os.environ, {"ARGUS_PINE_CONFIG": json.dumps(custom_sell_only)}):
                enriched_sell_only = engine._enrich_with_5node_council_and_ml(
                    "BTC/USD", dict(bullish_base_l2)
                )
                self.assertEqual(enriched_sell_only["signal"], "WAIT")
                self.assertEqual(enriched_sell_only["strategy"], "CUSTOM_MANUAL")
                self.assertEqual(enriched_sell_only["strategyId"], "CUSTOM_MANUAL")

            with mock.patch.dict(os.environ, {"ARGUS_PINE_CONFIG": json.dumps(custom_buy_only)}):
                enriched_buy_only = engine._enrich_with_5node_council_and_ml(
                    "BTC/USD", dict(bullish_base_l2)
                )
                self.assertEqual(enriched_buy_only["signal"], "BUY")
                self.assertEqual(enriched_buy_only["strategy"], "CUSTOM_MANUAL")
                self.assertEqual(enriched_buy_only["strategyId"], "CUSTOM_MANUAL")
                self.assertGreaterEqual(float(enriched_buy_only["convictionScore"]), 48.0)

    def test_v8_4_0_strategy_id_stamped_across_positions_and_journals(self):
        from types import SimpleNamespace

        custom_cfg = {
            "enabled": True,
            "strategyPreset": "CUSTOM_MANUAL",
            "tradeDirection": "BOTH",
            "sizingMode": "FIXED_CURRENCY_RISK",
            "fixedRiskCurrency": 30.0,
            "stopLossPct": 1.00,
            "takeProfitPct": 2.00,
            "trailingEnabled": False,
            "minConviction": 45.0,
            "chopFilter": False,
        }

        # 1. LOCAL_SIMULATION: altcoin SOL/USD entry + exit under CUSTOM_MANUAL
        sim_state = {
            "balance_usd": 10000.0,
            "weekly_net_profit_usd": 0.0,
            "wins": 0,
            "losses": 0,
            "active_positions": [],
            "ledger": [],
            "cooldown_until_by_symbol": {},
        }
        l2_sol = {
            "symbol": "SOL/USD",
            "signal": "BUY",
            "midPrice": 100.0,
            "imbalancePct": 14.0,
            "cvdDelta": 45.0,
        }
        with mock.patch.dict(os.environ, {"ARGUS_PINE_CONFIG": json.dumps(custom_cfg)}):
            ok, _ = engine.execute_trade_entry(sim_state, l2_sol)
            self.assertTrue(ok)
            self.assertEqual(len(sim_state["active_positions"]), 1)
            pos = sim_state["active_positions"][0]
            self.assertEqual(pos["strategyId"], "CUSTOM_MANUAL")
            self.assertEqual(pos["strategy_id"], "CUSTOM_MANUAL")
            # $30 fixed 1R risk / 1.00% SL = $3,000 notional (NOT Preset 1's hardcoded $2,000)
            self.assertEqual(pos["notional_usd"], 3000.0)
            self.assertAlmostEqual(float(pos["stop_price"]), 99.0, places=2)
            self.assertAlmostEqual(float(pos["target_price"]), 102.0, places=2)
            self.assertEqual(sim_state["ledger"][0]["record_type"], "OPEN")
            self.assertEqual(sim_state["ledger"][0]["strategyId"], "CUSTOM_MANUAL")

            # At +1.2% ($101.20), Preset 1-4 altcoin multistage PARTIAL_TP must NOT fire under CUSTOM_MANUAL
            pos["opened_epoch"] = time.time() - 300.0
            engine.evaluate_and_update_positions(sim_state, "SOL/USD", 101.20, "BUY")
            self.assertEqual(len(sim_state["active_positions"]), 1)
            self.assertFalse(bool(sim_state["active_positions"][0].get("partial_tp_done")))
            self.assertFalse(bool(sim_state["active_positions"][0].get("trailing_armed")))

            # At +2.1% ($102.10), fixed TP closes position and preserves strategyId="CUSTOM_MANUAL"
            engine.evaluate_and_update_positions(sim_state, "SOL/USD", 102.10, "BUY")
            self.assertEqual(len(sim_state["active_positions"]), 0)
            closed_sim = sim_state["ledger"][0]
            self.assertEqual(closed_sim["record_type"], "CLOSED_POSITION")
            self.assertEqual(closed_sim["strategyId"], "CUSTOM_MANUAL")
            self.assertEqual(closed_sim["close_reason"], "TAKE_PROFIT")

        # 2. MT5 Deal Ledger Pairing: comment="ARGUS:<strategyId>" + ticketStrategyMap fallback
        now_dt = datetime(2026, 11, 20, 16, 0, tzinfo=timezone.utc)
        t0 = int(now_dt.timestamp()) - 600
        t1 = int(now_dt.timestamp()) - 120
        mt5_deals = [
            SimpleNamespace(
                ticket=9001,
                position_id=701,
                magic=202604,
                entry=0,
                type=0,
                symbol="BTCUSD",
                price=90000.0,
                volume=0.05,
                time=t0,
                profit=0.0,
                commission=-0.20,
                swap=0.0,
                fee=0.0,
                comment="ARGUS:CUSTOM_MANUAL",
            ),
            SimpleNamespace(
                ticket=9002,
                position_id=701,
                magic=202604,
                entry=1,
                type=1,
                symbol="BTCUSD",
                price=90900.0,
                volume=0.05,
                time=t1,
                profit=45.0,
                commission=-0.20,
                swap=0.0,
                fee=0.0,
                comment="[tp 90900.00]",
            ),
            SimpleNamespace(
                ticket=9003,
                position_id=702,
                magic=202604,
                entry=0,
                type=0,
                symbol="EURUSD",
                price=1.0800,
                volume=0.10,
                time=t0,
                profit=0.0,
                commission=0.0,
                swap=0.0,
                fee=0.0,
                comment="ARGUS:QUANT_V4_1H_15M",
            ),
            SimpleNamespace(
                ticket=9004,
                position_id=702,
                magic=202604,
                entry=1,
                type=1,
                symbol="EURUSD",
                price=1.0830,
                volume=0.10,
                time=t1,
                profit=30.0,
                commission=0.0,
                swap=0.0,
                fee=0.0,
                comment="[tp 1.0830]",
            ),
        ]
        with mock.patch.object(engine, "load_mt5_runtime_meta", return_value={"ticketStrategyMap": {}}):
            mt5_res = engine.build_mt5_ledger_from_deals(
                mt5_deals,
                magic_set={202604},
                broker_upper="FTMO_MT5",
                account_mode="PAPER",
                now_dt=now_dt,
            )
        mt5_rows = mt5_res[0]
        pos701_rows = [r for r in mt5_rows if r.get("position_id") == "MT5-701"]
        pos702_rows = [r for r in mt5_rows if r.get("position_id") == "MT5-702"]
        self.assertEqual(len(pos701_rows), 2)
        self.assertTrue(all(r["strategyId"] == "CUSTOM_MANUAL" for r in pos701_rows))
        self.assertEqual(len(pos702_rows), 2)
        self.assertTrue(all(r["strategyId"] == "QUANT_V4_1H_15M" for r in pos702_rows))

        # 3. Alpaca SQLite FIFO Position & Closed Journal Stamping
        alpaca_rows = [
            {
                "client_order_id": "ARGUS-PAPER-TEST-101",
                "broker": "ALPACA",
                "account_mode": "PAPER",
                "owner": "ARGUS_COMMAND",
                "symbol": "BTC/USD",
                "side": "buy",
                "state": "FILLED",
                "broker_status": "FILLED",
                "filled_qty": "0.02",
                "filled_avg_price": "90000.00",
                "created_at": "2026-11-20T14:00:00Z",
                "updated_at": "2026-11-20T14:00:02Z",
                "quote_json": json.dumps({"strategyId": "CUSTOM_MANUAL"}),
                "broker_order_json": json.dumps({"filled_at": "2026-11-20T14:00:02Z"}),
            },
            {
                "client_order_id": "ARGUS-PAPER-TEST-102",
                "broker": "ALPACA",
                "account_mode": "PAPER",
                "owner": "ARGUS_COMMAND",
                "symbol": "BTC/USD",
                "side": "sell",
                "state": "FILLED",
                "broker_status": "FILLED",
                "filled_qty": "0.01",
                "filled_avg_price": "91200.00",
                "created_at": "2026-11-20T14:15:00Z",
                "updated_at": "2026-11-20T14:15:02Z",
                "quote_json": json.dumps({"strategyId": "CUSTOM_MANUAL", "reason": "TAKE_PROFIT"}),
                "broker_order_json": json.dumps({"filled_at": "2026-11-20T14:15:02Z"}),
            },
        ]
        with (
            mock.patch.object(engine, "_argus_auto_order_rows", return_value=alpaca_rows),
            mock.patch.object(engine, "load_alpaca_runtime_meta", return_value={}),
        ):
            pos_state = engine._argus_auto_position_state(account_mode="PAPER")
            owned = pos_state[0]
            self.assertEqual(len(owned), 1)
            self.assertEqual(owned[0]["strategyId"], "CUSTOM_MANUAL")

            annotated = engine.annotate_alpaca_position_ownership(
                [{"symbol": "BTC/USD", "qty": "0.01", "side": "BUY", "entry_price": 90000.0}],
                owned,
            )
            self.assertEqual(annotated[0]["strategyId"], "CUSTOM_MANUAL")

            alpaca_ledger = engine.format_argus_execution_ledger(
                alpaca_rows, respect_baseline=False, account_mode="PAPER"
            )
            self.assertEqual(len(alpaca_ledger), 2)
            closed_alpaca = next(r for r in alpaca_ledger if r["record_type"] == "CLOSED_POSITION")
            open_alpaca = next(r for r in alpaca_ledger if r["record_type"] == "OPEN")
            self.assertEqual(closed_alpaca["strategyId"], "CUSTOM_MANUAL")
            self.assertEqual(open_alpaca["strategyId"], "CUSTOM_MANUAL")


class ArgusMt5NetPnlCommissionAndSwapTests(unittest.TestCase):
    """Verify MT5 closed-deal accounting reconciles gross profit + round-trip commission + swap + fee
    to the exact cent (matching FTMO MetriX) across all MT5 broker commission structures."""

    def test_ftmo_closed_deal_reconciles_profit_commission_and_swap_to_exact_18_94(self):
        import types

        now_dt = datetime(2026, 12, 8, 15, 0, tzinfo=timezone.utc)
        t_open = int((now_dt - timedelta(hours=14)).timestamp())
        t_close = int((now_dt - timedelta(minutes=10)).timestamp())

        # Topology A: FTMO charges full round-turn commission (-30.00) on DEAL_ENTRY_IN (entry=0)
        # while profit (+54.35) and overnight swap (-5.41) post on DEAL_ENTRY_OUT (entry=1).
        ftmo_deals = [
            types.SimpleNamespace(
                ticket=88001,
                position_id=55001,
                magic=202604,
                entry=0,
                type=0,
                symbol="XAUUSD",
                price=2650.00,
                volume=5.00,
                time=t_open,
                profit=0.00,
                commission=-30.00,
                swap=0.00,
                fee=0.00,
                comment="ARGUS:QUANT_V4_1H_15M",
            ),
            types.SimpleNamespace(
                ticket=88002,
                position_id=55001,
                magic=202604,
                entry=1,
                type=1,
                symbol="XAUUSD",
                price=2650.11,
                volume=5.00,
                time=t_close,
                profit=54.35,
                commission=0.00,
                swap=-5.41,
                fee=0.00,
                comment="[tp 2650.11]",
            ),
        ]

        with mock.patch.object(engine, "load_mt5_runtime_meta", return_value={"ticketStrategyMap": {}}):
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
                ftmo_deals,
                magic_set={202604},
                broker_upper="FTMO_MT5",
                account_mode="REAL",
                now_dt=now_dt,
            )

        closed_row = next(r for r in ledger if r["record_type"] == "CLOSED_POSITION")
        self.assertEqual(closed_row["gross_pnl"], 54.35)
        self.assertEqual(closed_row["commission"], -30.00)
        self.assertEqual(closed_row["swap"], -5.41)
        self.assertEqual(closed_row["net_pnl"], 18.94)
        self.assertEqual(closed_row["pl_usd"], 18.94)
        self.assertEqual(daily_realized, 18.94)
        self.assertEqual(weekly_realized, 18.94)
        self.assertEqual(monthly_realized, 18.94)
        self.assertEqual(daily_wins, 1)
        self.assertEqual(daily_losses, 0)

        # Topology B: 50/50 split ECN commission (-15.00 on entry=0, -15.00 on entry=1) + single exit-deal commission
        split_and_single_deals = [
            types.SimpleNamespace(
                ticket=88101,
                position_id=55002,
                magic=202604,
                entry=0,
                type=1,
                symbol="EURUSD",
                price=1.0850,
                volume=5.00,
                time=t_open,
                profit=0.00,
                commission=-15.00,
                swap=0.00,
                fee=0.00,
                comment="ARGUS:APEX_5M_HYBRID",
            ),
            types.SimpleNamespace(
                ticket=88102,
                position_id=55002,
                magic=202604,
                entry=1,
                type=0,
                symbol="EURUSD",
                price=1.0839,
                volume=5.00,
                time=t_close,
                profit=54.35,
                commission=-15.00,
                swap=-5.41,
                fee=0.00,
                comment="ARGUS_CLOSE_OWNED",
            ),
            types.SimpleNamespace(
                ticket=88202,
                position_id=55003,
                magic=202604,
                entry=1,
                type=1,
                symbol="GBPUSD",
                price=1.3000,
                volume=5.00,
                time=t_close,
                profit=54.35,
                commission=-30.00,
                swap=-5.41,
                fee=0.00,
                comment="ARGUS_EXIT",
            ),
        ]

        with mock.patch.object(engine, "load_mt5_runtime_meta", return_value={"ticketStrategyMap": {}}):
            res2 = engine.build_mt5_ledger_from_deals(
                split_and_single_deals,
                magic_set={202604},
                broker_upper="ROBOFOREX_MT5",
                account_mode="REAL",
                now_dt=now_dt,
            )

        closed_rows2 = [r for r in res2[0] if r["record_type"] == "CLOSED_POSITION"]
        self.assertEqual(len(closed_rows2), 2)
        for row in closed_rows2:
            self.assertEqual(row["gross_pnl"], 54.35)
            self.assertEqual(row["commission"], -30.00)
            self.assertEqual(row["swap"], -5.41)
            self.assertEqual(row["net_pnl"], 18.94)
            self.assertEqual(row["pl_usd"], 18.94)
        self.assertEqual(res2[1], 37.88)

    def test_client_account_hash_binds_only_live_non_demo_accounts(self):
        live_hash = engine.compute_client_account_hash("ftmo_mt5", "15209988", account_mode="REAL", is_demo=False)
        self.assertEqual(len(live_hash), 64)
        self.assertEqual(
            live_hash,
            engine.compute_client_account_hash("FTMO_MT5", " 15209988 ", account_mode="REAL", is_demo=False),
        )
        # Paper / Demo / Local Simulation must ALWAYS return empty string
        self.assertEqual(engine.compute_client_account_hash("FTMO_MT5", "15209988", account_mode="PAPER", is_demo=False), "")
        self.assertEqual(engine.compute_client_account_hash("FTMO_MT5", "15209988", account_mode="REAL", is_demo=True), "")
        self.assertEqual(engine.compute_client_account_hash("LOCAL_SIMULATION", "SIM1", account_mode="REAL", is_demo=False), "")


class ArgusV850Phase1AndPhase2StrategyTests(unittest.TestCase):
    """Phase 1 & Phase 2 v8.5.0 regression suite:
    1. Backtester symbol pass-through & canonicalization (XAU/USD and EUR/USD never default to BTC/USD).
    2. Preset 2 (APEX_5M_HYBRID) deterministic 15m/1H SMC OB/FVG Opposition Shield.
    3. Unified Preset 3/4 (MARKOV_SMC_VOTING) + STOCHASTIC_SMC backward-compatibility alias.
    4. Preset DESTROYER_ANGEL_MOTIF M5 state machine (SFP -> MSS -> <=5-bar OB/FVG retest -> DXY gate -> 2.0R) + Walk-Forward Live Gate.
    """

    @staticmethod
    def _build_trending_bars(start_px, step_up, step_pullback, count=180, step_ms=300000):
        bars = []
        px = float(start_px)
        base_ts = 1775000000000
        for idx in range(count):
            pct = step_pullback if (idx % 6 == 2) else step_up
            o_p = px
            c_p = round(o_p * (1.0 + pct), 5)
            hi = round(max(o_p, c_p) * 1.0008, 5)
            lo = round(min(o_p, c_p) * 0.9992, 5)
            bars.append([base_ts + idx * step_ms, str(o_p), str(hi), str(lo), str(c_p), "2500"])
            px = c_p
        return bars

    def test_v8_5_0_backtester_symbol_passthrough_xau_and_eur_never_fallback_to_btc(self):
        import io

        xau_bars = self._build_trending_bars(start_px=2650.0, step_up=0.0022, step_pullback=-0.0018, count=180)
        eur_bars = self._build_trending_bars(start_px=1.0820, step_up=0.0014, step_pullback=-0.0011, count=180)

        for xau_alias in ("XAU/USD", "xau/usd", "XAUUSD+", "XAU_USD", "OANDA:XAUUSD.cash", "XAU/USD (Gold)"):
            res_xau = engine.run_strategy_backtest(
                symbol=xau_alias,
                strategy_preset="CUSTOM_MANUAL",
                risk_pct=2.0,
                broker="FTMO_MT5",
                klines_override=xau_bars,
                pine_config_override={
                    "enabled": True,
                    "strategyPreset": "CUSTOM_MANUAL",
                    "chopFilter": False,
                    "rsiBuyMax": 85.0,
                    "minConviction": 45.0,
                    "riskPctPerTrade": 2.0,
                    "stopLossPct": 0.60,
                    "takeProfitPct": 1.20,
                },
            )
            self.assertTrue(res_xau["success"], f"XAU backtest failed for alias {xau_alias}")
            self.assertEqual(res_xau["symbol"], "XAU/USD")
            self.assertNotEqual(res_xau["symbol"], "BTC/USD")
            self.assertGreater(res_xau["totalTrades"], 0)
            for tr in res_xau["allTrades"]:
                self.assertEqual(tr["symbol"], "XAU/USD")
                self.assertTrue(2400.0 <= float(tr["entryPrice"]) <= 3500.0)
                self.assertIn("initialTp", tr)

        for eur_alias in ("EUR/USD", "EURUSD.pro", "EUR_USD", "FX:EURUSD#"):
            res_eur = engine.run_strategy_backtest(
                symbol=eur_alias,
                strategy_preset="CUSTOM_MANUAL",
                risk_pct=2.0,
                broker="FTMO_MT5",
                klines_override=eur_bars,
                pine_config_override={
                    "enabled": True,
                    "strategyPreset": "CUSTOM_MANUAL",
                    "chopFilter": False,
                    "rsiBuyMax": 85.0,
                    "minConviction": 45.0,
                    "riskPctPerTrade": 2.0,
                    "stopLossPct": 0.35,
                    "takeProfitPct": 0.70,
                },
            )
            self.assertTrue(res_eur["success"], f"EUR backtest failed for alias {eur_alias}")
            self.assertEqual(res_eur["symbol"], "EUR/USD")
            self.assertNotEqual(res_eur["symbol"], "BTC/USD")
            self.assertGreater(res_eur["totalTrades"], 0)
            for tr in res_eur["allTrades"]:
                self.assertEqual(tr["symbol"], "EUR/USD")
                self.assertTrue(1.00 <= float(tr["entryPrice"]) <= 1.35)

        # Confirm XAU/USD and EUR/USD use distinct symbol specs & never share BTC/USD prices
        self.assertNotEqual(res_xau["avgSpreadPoints"], res_eur["avgSpreadPoints"])
        self.assertNotEqual(res_xau["allTrades"][0]["entryPrice"], res_eur["allTrades"][0]["entryPrice"])

        # Empty or whitespace symbol must fail explicitly rather than silently simulating BTC/USD
        res_empty = engine.run_strategy_backtest(symbol="   ", strategy_preset="QUANT_V4_1H_15M", klines_override=xau_bars)
        self.assertFalse(res_empty["success"])
        self.assertNotEqual(res_empty.get("symbol"), "BTC/USD")

        # Verify main() reads runtime['symbol'] from stdin JSON (including UTF-8 BOM tolerance) and passes it to run_strategy_backtest
        captured_calls = []

        def _fake_bt(**kwargs):
            captured_calls.append(kwargs)
            return {"success": True, "symbol": engine._canonicalize_backtest_symbol(kwargs["symbol"]), "totalTrades": 1}

        fake_stdin = io.StringIO('\ufeff{"broker":"FTMO_MT5","accountMode":"PAPER","symbol":"EUR/USD","credentials":{}}')
        fake_stdout = io.StringIO()
        with (
            mock.patch.dict(
                os.environ,
                {"ARGUS_ACTION": "RUN_STRATEGY_BACKTEST", "ARGUS_SYMBOL": "BTC/USD", "ARGUS_BROKER": "FTMO_MT5"},
            ),
            mock.patch.object(sys, "stdin", fake_stdin),
            mock.patch.object(sys, "stdout", fake_stdout),
            mock.patch.object(engine, "run_strategy_backtest", side_effect=_fake_bt),
        ):
            engine.main()
        self.assertEqual(len(captured_calls), 1)
        self.assertEqual(captured_calls[0]["symbol"], "EUR/USD")
        parsed_out = json.loads(fake_stdout.getvalue().strip())
        self.assertEqual(parsed_out["symbol"], "EUR/USD")

    def test_v8_5_0_preset2_apex_smc_opposition_shield_blocks_opposing_ob_fvg_and_allows_clear_path(self):
        # 1. Construct 15m series with an unmitigated Bearish Supply FVG directly overhead [2662.0 - 2668.0]
        opens_sup, highs_sup, lows_sup, closes_sup, vols_sup = [], [], [], [], []
        for _ in range(15):
            opens_sup.append(2670.0)
            highs_sup.append(2672.0)
            lows_sup.append(2668.0)
            closes_sup.append(2669.0)
            vols_sup.append(1000.0)
        # Strong bearish displacement candle creating Bearish FVG between lows[-3]=2668.0 and highs[-1]=2658.0
        opens_sup.append(2668.5)
        highs_sup.append(2669.0)
        lows_sup.append(2656.0)
        closes_sup.append(2657.0)
        vols_sup.append(3500.0)
        for _ in range(4):
            opens_sup.append(2656.5)
            highs_sup.append(2658.0)
            lows_sup.append(2654.0)
            closes_sup.append(2657.5)
            vols_sup.append(1200.0)

        m15_supply_tuple = (opens_sup, highs_sup, lows_sup, closes_sup, vols_sup)
        buy_blocked = engine.evaluate_smc_opposition_shield(
            symbol="XAU/USD",
            proposed_side="BUY",
            entry_price=2657.5,
            m15_tuple=m15_supply_tuple,
            h1_tuple=None,
            target_distance_pct=0.0085,
        )
        self.assertTrue(buy_blocked["blocked"])
        self.assertEqual(buy_blocked["blockingZone"]["side"], "SUPPLY")
        self.assertIn("SMC Opposition Shield", buy_blocked["reason"])

        # SELL in the direction of overhead supply (no underlying demand) must NOT be blocked
        sell_clear = engine.evaluate_smc_opposition_shield(
            symbol="XAU/USD",
            proposed_side="SELL",
            entry_price=2657.5,
            m15_tuple=m15_supply_tuple,
            h1_tuple=None,
            target_distance_pct=0.0085,
        )
        self.assertFalse(sell_clear["blocked"])

        # 2. Construct 15m series with an unmitigated Bullish Demand FVG directly underfoot [1.0810 - 1.0835]
        opens_dem, highs_dem, lows_dem, closes_dem, vols_dem = [], [], [], [], []
        for _ in range(15):
            opens_dem.append(1.0800)
            highs_dem.append(1.0810)
            lows_dem.append(1.0792)
            closes_dem.append(1.0805)
            vols_dem.append(1000.0)
        # Strong bullish displacement creating Bullish FVG between 1.0810 and 1.0838
        opens_dem.append(1.0806)
        highs_dem.append(1.0848)
        lows_dem.append(1.0805)
        closes_dem.append(1.0845)
        vols_dem.append(3500.0)
        for _ in range(4):
            opens_dem.append(1.0842)
            highs_dem.append(1.0850)
            lows_dem.append(1.0838)
            closes_dem.append(1.0840)
            vols_dem.append(1100.0)

        m15_demand_tuple = (opens_dem, highs_dem, lows_dem, closes_dem, vols_dem)
        sell_blocked = engine.evaluate_smc_opposition_shield(
            symbol="EUR/USD",
            proposed_side="SELL",
            entry_price=1.0840,
            m15_tuple=m15_demand_tuple,
            h1_tuple=None,
            target_distance_pct=0.0050,
        )
        self.assertTrue(sell_blocked["blocked"])
        self.assertEqual(sell_blocked["blockingZone"]["side"], "DEMAND")

    def test_v8_5_0_unified_preset_markov_smc_voting_and_stochastic_smc_backward_compat_alias(self):
        self.assertIn("MARKOV_SMC_VOTING", engine.ALLOWED_STRATEGY_IDS)
        self.assertIn("STOCHASTIC_SMC", engine.ALLOWED_STRATEGY_IDS)
        self.assertEqual(engine.resolve_canonical_strategy_preset("STOCHASTIC_SMC"), "MARKOV_SMC_VOTING")
        self.assertEqual(engine.resolve_canonical_strategy_preset("MARKOV_SMC_VOTING"), "MARKOV_SMC_VOTING")

        bars = self._build_trending_bars(start_px=2600.0, step_up=0.0014, step_pullback=-0.0005, count=160)
        o_l = [float(r[1]) for r in bars[-60:]]
        h_l = [float(r[2]) for r in bars[-60:]]
        l_l = [float(r[3]) for r in bars[-60:]]
        c_l = [float(r[4]) for r in bars[-60:]]
        v_l = [float(r[5]) for r in bars[-60:]]
        tup = (o_l, h_l, l_l, c_l, v_l)

        eval_markov = engine._evaluate_smc_stochastic_markov_strategy(
            "XAU/USD", "MARKOV_SMC_VOTING", c_l[-1], tup, min_conv_gate=62.0, m15_tuple=tup, h1_tuple=tup
        )
        eval_alias = engine._evaluate_smc_stochastic_markov_strategy(
            "XAU/USD", "STOCHASTIC_SMC", c_l[-1], tup, min_conv_gate=62.0, m15_tuple=tup, h1_tuple=tup
        )
        self.assertEqual(eval_markov["signal"], eval_alias["signal"])
        self.assertEqual(eval_markov["confidencePct"], eval_alias["confidencePct"])
        self.assertEqual(eval_markov["buyVotes"], eval_alias["buyVotes"])
        self.assertEqual(eval_markov["sellVotes"], eval_alias["sellVotes"])
        self.assertEqual(eval_alias["resolvedPreset"], "MARKOV_SMC_VOTING")

        bt_markov = engine.run_strategy_backtest(
            symbol="XAU/USD",
            strategy_preset="MARKOV_SMC_VOTING",
            broker="FTMO_MT5",
            klines_override=bars,
            pine_config_override={"enabled": True, "strategyPreset": "MARKOV_SMC_VOTING", "minConviction": 62.0},
        )
        bt_alias = engine.run_strategy_backtest(
            symbol="XAU/USD",
            strategy_preset="STOCHASTIC_SMC",
            broker="FTMO_MT5",
            klines_override=bars,
            pine_config_override={"enabled": True, "strategyPreset": "STOCHASTIC_SMC", "minConviction": 62.0},
        )
        self.assertTrue(bt_markov["success"])
        self.assertTrue(bt_alias["success"])
        self.assertEqual(bt_alias["strategyPreset"], "STOCHASTIC_SMC")
        self.assertEqual(bt_alias["resolvedStrategyId"], "MARKOV_SMC_VOTING")
        self.assertEqual(bt_markov["totalTrades"], bt_alias["totalTrades"])
        self.assertEqual(bt_markov["netReturnR"], bt_alias["netReturnR"])

    def test_v8_5_0_destroyer_angel_motif_m5_state_machine_dxy_gate_5bar_expiry_and_live_gate(self):
        # Build deterministic M5 Bullish Destroyer Angel Motif:
        # Bars 0..19: range [1998.0 .. 2003.0] (macro_low = 1998.0, internal_swing_h = 2003.0)
        # Bar 20 (SFP): sweeps below 1998.0 down to sweep_wick = 1995.0, closes back above at 1999.2
        # Bar 21: down-candle OB [1997.5 .. 1999.5]
        # Bar 22 (MSS): strong bullish displacement [1998.8 -> 2006.5] breaking > 2003.0 & leaving Bullish FVG
        # Bar 23: continuation [2006.5 -> 2007.2] (low 2005.5 > Bar 21 high 2000.0 -> Bullish FVG [2000.0 .. 2005.5])
        # Bar 24 (Bar +2 after MSS <= 5): pullback retest dipping to 2002.0 inside FVG/OB and closing green at 2003.8
        opens, highs, lows, closes, vols = [], [], [], [], []
        for i in range(20):
            base = 2000.0 + (0.4 if i % 2 == 0 else -0.4)
            opens.append(base)
            highs.append(2003.0 if i == 17 else base + 1.2)
            lows.append(1998.0 if i == 12 else base - 1.2)
            closes.append(base + 0.2)
            vols.append(1000.0)
        # Bar 20: Macro SSL Sweep (SFP)
        opens.append(1999.0)
        highs.append(2000.2)
        lows.append(1995.0)
        closes.append(1999.2)
        vols.append(2200.0)
        # Bar 21: Bearish Order Block origin candle before displacement
        opens.append(1999.4)
        highs.append(2000.0)
        lows.append(1997.6)
        closes.append(1998.5)
        vols.append(1500.0)
        # Bar 22: Bullish MSS with strong displacement (> 2003.0)
        opens.append(1998.6)
        highs.append(2007.0)
        lows.append(1998.4)
        closes.append(2006.5)
        vols.append(4000.0)
        # Bar 23: Post-MSS impulse completing 3-bar Bullish FVG [2000.0 .. 2005.2]
        opens.append(2006.4)
        highs.append(2007.8)
        lows.append(2005.2)
        closes.append(2007.0)
        vols.append(2400.0)
        # Bar 24 (bars_since_mss = 2 <= 5): Pullback / retest into newly formed FVG & bullish rejection
        opens.append(2003.2)
        highs.append(2004.5)
        lows.append(2001.8)
        closes.append(2004.0)
        vols.append(1800.0)

        bearish_dxy = [105.0 - i * 0.08 for i in range(25)]
        bullish_dxy = [103.0 + i * 0.08 for i in range(25)]
        bullish_eurusd = [1.0700 + i * 0.0006 for i in range(25)]

        # 1. Valid Bullish Motif + Bearish DXY -> BUY with SL strictly below 1995.0 sweep wick & exact 1:2 (2.0R) TP
        res_long = engine.evaluate_destroyer_angel_motif(
            symbol="XAU/USD",
            m5_tuple=(opens, highs, lows, closes, vols),
            mid_price=2004.0,
            dxy_closes=bearish_dxy,
            allow_chop_gate=False,
        )
        self.assertEqual(res_long["signal"], "BUY")
        self.assertEqual(res_long["strategyId"], "DESTROYER_ANGEL_MOTIF")
        self.assertEqual(res_long["state"], "RETEST_TRIGGERED")
        self.assertLessEqual(res_long["barsSinceMss"], 5)
        self.assertLess(res_long["stopPrice"], 1995.0)
        sl_dist = 2004.0 - float(res_long["stopPrice"])
        tp_dist = float(res_long["targetPrice"]) - 2004.0
        self.assertAlmostEqual(tp_dist / sl_dist, 2.0, places=3)

        # 2. Validated EUR/USD inverse proxy (Bullish EUR/USD == Bearish DXY) confirms Long identically
        res_proxy = engine.evaluate_destroyer_angel_motif(
            symbol="XAU/USD",
            m5_tuple=(opens, highs, lows, closes, vols),
            mid_price=2004.0,
            eurusd_closes=bullish_eurusd,
            allow_chop_gate=False,
        )
        self.assertEqual(res_proxy["signal"], "BUY")
        self.assertEqual(res_proxy["dxyGate"]["source"], "EURUSD_INVERSE_PROXY")
        self.assertEqual(res_proxy["dxyGate"]["dxyTrend"], "BEARISH")

        # 3. Opposing Bullish DXY must VETO the Long setup
        res_veto = engine.evaluate_destroyer_angel_motif(
            symbol="XAU/USD",
            m5_tuple=(opens, highs, lows, closes, vols),
            mid_price=2004.0,
            dxy_closes=bullish_dxy,
            allow_chop_gate=False,
        )
        self.assertEqual(res_veto["signal"], "WAIT")
        self.assertEqual(res_veto["state"], "DXY_CORRELATION_VETO")

        # 4. Pullback occurring > 5 bars after MSS (e.g., Bar +7) must EXPIRE and return WAIT
        exp_o, exp_h, exp_l, exp_c, exp_v = list(opens[:-1]), list(highs[:-1]), list(lows[:-1]), list(closes[:-1]), list(vols[:-1])
        for _ in range(5):
            exp_o.append(2007.0)
            exp_h.append(2008.0)
            exp_l.append(2006.5)
            exp_c.append(2007.4)
            exp_v.append(1200.0)
        # Retest arrives on bar +7 after MSS (expired!)
        exp_o.append(2003.2)
        exp_h.append(2004.5)
        exp_l.append(2001.8)
        exp_c.append(2004.0)
        exp_v.append(1800.0)
        res_expired = engine.evaluate_destroyer_angel_motif(
            symbol="XAU/USD",
            m5_tuple=(exp_o, exp_h, exp_l, exp_c, exp_v),
            mid_price=2004.0,
            dxy_closes=bearish_dxy,
            allow_chop_gate=False,
        )
        self.assertEqual(res_expired["signal"], "WAIT")

        # 5. Symmetric Bearish Motif + Bullish DXY -> SELL with SL strictly above sweep wick & exact 2.0R TP
        s_opens = [4000.0 - x for x in opens]
        s_closes = [4000.0 - x for x in closes]
        s_highs = [4000.0 - x for x in lows]
        s_lows = [4000.0 - x for x in highs]
        res_short = engine.evaluate_destroyer_angel_motif(
            symbol="XAU/USD",
            m5_tuple=(s_opens, s_highs, s_lows, s_closes, vols),
            mid_price=s_closes[-1],
            dxy_closes=bullish_dxy,
            allow_chop_gate=False,
        )
        self.assertEqual(res_short["signal"], "SELL")
        self.assertGreater(res_short["stopPrice"], 4000.0 - 1995.0)
        s_sl_dist = float(res_short["stopPrice"]) - s_closes[-1]
        s_tp_dist = s_closes[-1] - float(res_short["targetPrice"])
        self.assertAlmostEqual(s_tp_dist / s_sl_dist, 2.0, places=3)

        # 6. Mandatory Walk-Forward Live Gate blocks REAL mode auto-execution while keeping PAPER & Backtester unlocked
        blocked_real, reason_real = engine.is_strategy_blocked_for_live_mode("DESTROYER_ANGEL_MOTIF", "REAL")
        blocked_paper, _ = engine.is_strategy_blocked_for_live_mode("DESTROYER_ANGEL_MOTIF", "PAPER")
        self.assertTrue(blocked_real)
        self.assertIn("WALK-FORWARD LIVE GATE", reason_real)
        self.assertFalse(blocked_paper)

    def test_preset1_closed_bar_half_r_breakeven_stage0_parity(self):
        # 1. Preset 1 BUY: closed_r >= 0.50 moves SL to exact entry (0.0R, no fee offset)
        buy_be = engine._compute_dynamic_trailing_brackets(
            100.0,
            100.50,
            100.55,
            broker="FTMO_MT5",
            symbol="XAU/USD",
            side="BUY",
            initial_sl_price=99.0,  # 1R = 1.00
            strategy_preset="QUANT_V4_1H_15M",
        )
        self.assertTrue(buy_be["trailingArmed"])
        self.assertEqual(buy_be["stopPrice"], 100.0)
        self.assertEqual(buy_be["dynamicSlPct"], Decimal("0"))

        # 2. Preset 1 SELL: closed_r >= 0.50 moves SL to exact entry (0.0R, no fee offset)
        sell_be = engine._compute_dynamic_trailing_brackets(
            100.0,
            99.50,
            99.45,
            broker="FTMO_MT5",
            symbol="XAU/USD",
            side="SELL",
            initial_sl_price=101.0,  # 1R = 1.00
            strategy_preset="QUANT_V4_1H_15M",
        )
        self.assertTrue(sell_be["trailingArmed"])
        self.assertEqual(sell_be["stopPrice"], 100.0)
        self.assertEqual(sell_be["dynamicSlPct"], Decimal("0"))

        # 3. Closed-bar parity: peak_r >= 0.50 while closed_r < 0.50 stays at initial SL
        buy_wick_only = engine._compute_dynamic_trailing_brackets(
            100.0,
            100.49,
            100.80,
            broker="FTMO_MT5",
            symbol="XAU/USD",
            side="BUY",
            initial_sl_price=99.0,
            strategy_preset="QUANT_V4_1H_15M",
        )
        self.assertFalse(buy_wick_only["trailingArmed"])
        self.assertEqual(buy_wick_only["stopPrice"], 99.0)

        sell_wick_only = engine._compute_dynamic_trailing_brackets(
            100.0,
            99.51,
            99.20,
            broker="FTMO_MT5",
            symbol="XAU/USD",
            side="SELL",
            initial_sl_price=101.0,
            strategy_preset="QUANT_V4_1H_15M",
        )
        self.assertFalse(sell_wick_only["trailingArmed"])
        self.assertEqual(sell_wick_only["stopPrice"], 101.0)

        # 4. Non-Preset-1 calls do NOT trigger Stage 0 at +0.50R
        for other_preset in ("APEX_5M_HYBRID", None):
            other_buy = engine._compute_dynamic_trailing_brackets(
                100.0,
                100.55,
                100.60,
                broker="FTMO_MT5",
                symbol="XAU/USD",
                side="BUY",
                initial_sl_price=99.0,
                strategy_preset=other_preset,
            )
            self.assertFalse(other_buy["trailingArmed"], f"Expected unarmed for preset={other_preset}")
            self.assertEqual(other_buy["stopPrice"], 99.0)


if __name__ == "__main__":
    unittest.main(verbosity=2)

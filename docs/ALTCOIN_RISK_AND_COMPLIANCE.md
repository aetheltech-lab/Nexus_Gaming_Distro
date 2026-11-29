# ARGUS Trading Platform v1.2.0 — Altcoin Risk & EU MiCA Compliance Architecture

## 1. Curated Liquid Altcoin Universe & Strict Scope Exclusions
ARGUS v1.2.0 expands its multi-asset institutional scanner to **27 unique symbols** across four distinct market regimes, maintaining a strict separation between **Crypto Majors** (`BTC/USD`, `ETH/USD`) and the **Curated Liquid Altcoin Basket** (`ALTCOIN_TIER_BASKET`):

- **Tier-1 Liquid Altcoins (8):** `SOL/USD`, `BNB/USD`, `XRP/USD`, `DOGE/USD`, `AVAX/USD`, `LINK/USD`, `ADA/USD`, `TON/USD`
- **Tier-2 Liquid Altcoins (3):** `SUI/USD`, `AAVE/USD`, `NEAR/USD`

### Hard Compliance & Non-Custodial Boundaries
- **Zero DeFi / DEX / On-Chain Execution:** ARGUS never connects to decentralized exchanges (e.g., Solana DEX, Uniswap, Raydium), smart-contract routers, or bridging protocols.
- **Zero Low-Cap or Unregulated Meme Tokens:** Micro-cap, illiquid, or newly launched tokens are excluded by design.
- **Zero Custodial Key Material:** ARGUS never requests, stores, or processes blockchain wallet seed phrases or on-chain private keys. Broker and exchange API credentials are stored locally on the user's workstation using OS-native Windows DPAPI encryption and are never transmitted to external AI models or third-party servers.
- **Zero Paid or Unverified Feeds:** Market microstructure, liquidity, and catalyst signals rely exclusively on `$0` official exchange/broker REST market-data endpoints (`Ticker`, `Depth`, `OHLC`).

---

## 2. Pre-Trade Liquidity, Spread, ATR & Catalyst Gates
Every altcoin candidate must clear four deterministic quantitative filters prior to order routing:

1. **24-Hour Quote Volume Floor (`LIQUIDITY_GATE_BLOCKED`):**
   - Requires trailing 24-hour exchange quote volume `>= $50,000,000 USD` equivalent. Symbols falling below this floor are blocked automatically.
2. **Tiered Live Bid-Ask Spread Ceiling (`SPREAD_GATE_BLOCKED`):**
   - **Tier-1 Altcoins:** Maximum live spread `<= 0.15%`.
   - **Tier-2 Altcoins:** Maximum live spread `<= 0.25%`.
3. **L2 Order-Book Slippage & Depth Verification (`SLIPPAGE_DEPTH_BLOCKED`):**
   - Evaluates live Level-2 order-book depth within `0.25%` of top-of-book. Available liquidity within that band must be at least **`5x` the intended order notional**, and estimated VWAP fill slippage must not exceed `0.25%`.
4. **14-Period ATR Volatility Calibration & `$0` Volume-Surge Catalyst:**
   - Stop-loss, `+1.5R` partial take-profit, full target, and trailing stop distances scale dynamically from 14-period Average True Range (`compute_altcoin_atr_brackets`) while accounting for round-trip spot fees (`0.52%` conservative baseline on Kraken Spot).
   - Relative Volume Surge (`>= 3.0x` rolling 20-bar volume average) paired with candle close strength (`>= 0.68` bullish / `<= 0.32` bearish) and L2 order-book imbalance / CVD confirmation provides zero-cost momentum confirmation (`detect_volume_surge_catalyst`), while the **BTC Macro Leader Shield** remains active to veto altcoin longs during sharp `BTC/USD` sell-offs.

---

## 3. Multi-Stage Exit Engine & Isolated Altcoin Risk Pool
Altcoin positions are governed by a dedicated 4-stage exit state machine (`evaluate_altcoin_multistage_exit`) and an isolated risk budget (`get_effective_altcoin_pool_limits`):

- **Isolated Altcoin Risk Pool:**
  - Default maximum concurrent altcoin positions: **`2`** (`maxAltcoinPositions = 2`, independent of FX/Metals/Equities and `BTC`/`ETH` majors).
  - Default per-trade altcoin risk cap: **`0.75%`** of account equity (`altcoinMaxRiskPct = 0.75%`).
- **4-Stage Exit Lifecycle:**
  - **Stage 1 (`PARTIAL_TP` at `+1.5R`):** Closes `50%` of position volume when both halves satisfy exchange `ordermin` / `costmin` precision rules. If position size is below `2x ordermin`, ARGUS skips the split cleanly and immediately locks a fee-adjusted breakeven + trailing stop without triggering exchange minimum-size rejections.
  - **Stage 2 (Breakeven + Fee Buffer):** Shifts active stop-loss above entry (for longs) by round-trip exchange fees plus a `0.12%` spread buffer once `+1.5R` is achieved.
  - **Stage 3 (`TRAIL_STOP`):** Trails peak favorable excursion using ATR-scaled distance (`1.15x ATR`, bounded between `0.25%` and `0.90%`).
  - **Stage 4 (`TIME_STOP` — 60-Minute Momentum Decay):** Exits stagnant altcoin trades held `>= 60 minutes` (`3,600s` configurable) when peak and current excursion remain `< +0.5R` and order-flow momentum has decayed.
- **Structured Execution Telemetry:** Every closed trade records `expected_mid_price`, `fillPrice` / `exit_price`, `measured_slippage_pct`, and `exit_reason` (`PARTIAL_TP`, `TRAIL_STOP`, `TIME_STOP`, `HARD_SL`) in the local audit journal.

---

## 4. Official Kraken Spot (`KRAKEN_SPOT`) — EU MiCA & Non-Custodial API Guard
1. **Official Kraken Spot REST API Only:**
   - Connects exclusively to `https://api.kraken.com/0/public/...` and `https://api.kraken.com/0/private/...` using HMAC-SHA512 `API-Sign` authentication and strictly monotonic microsecond nonces.
   - In `PAPER` mode, ARGUS executes against a local simulated ledger (`argus_kraken_paper_state.json`) hydrated by live Kraken public order books (and optional `validate=true` pre-flight validation when API keys are configured), without relying on unofficial sandbox endpoints.
2. **EU Markets in Crypto-Assets (MiCA) Quote Enforcement:**
   - Only **`EUR`** (13 pairs) and **`USDC`** (10 pairs; `SUI`, `AAVE`, and `NEAR` are automatically locked when `USDC` is selected) spot quote currencies are permitted.
   - **`USDT` spot pairs are strictly disabled and hard-rejected** across UI configuration, IPC sanitization, and Python execution layers (`enforce_kraken_mica_quote`).
3. **Mandatory Trade-Only API Key Permission Guard (`KRAKEN_WITHDRAW_ENABLED` Block):**
   - During both Broker Vault connection testing and live session initialization, `verify_kraken_trade_only_key()` performs a read-only permission check via `POST /0/private/WithdrawStatus` (an endpoint that solely queries historical withdrawal status and never initiates transfers).
   - If `WithdrawStatus` succeeds (`error == []`), indicating the API key has **`Withdraw Funds`** enabled, ARGUS **immediately hard-rejects the connection** and instructs the user to disable withdrawal permissions in Kraken Security -> API settings.
   - Connection is permitted **only** when `WithdrawStatus` returns `EAPI:Invalid permissions` / `Permission denied` while `Balance` and `OpenOrders` succeed.
4. **Live Opt-In & Precision Clamping:**
   - Altcoin symbols default to deselected when switching into `LIVE` (`REAL`) mode until explicitly enabled by the user following a one-time click-wrap risk acknowledgment (`argus_live_altcoin_ack_v1`).
   - All orders enforce live `/0/public/AssetPairs` `lot_decimals`, `pair_decimals`, `ordermin`, and `costmin`, and closing `sell` orders clamp quantity against actual settled base-asset balance so fee deductions never cause `Insufficient funds` errors.

---

## 5. Regulatory Scope, Personal-Use License & Tax Reporting Responsibility
- **MiFID II / EU MiCA Non-Advisory Software Tool:** ARGUS Trading Platform is locally executed desktop execution and quantitative analytics software. Aetheltech does not act as an investment advisor, portfolio manager, broker-dealer, or Crypto-Asset Service Provider (CASP), never takes custody of client funds, and provides no personalized investment advice.
- **Single-User Personal-Use License:** Each license is granted for personal use by the licensed individual on their own brokerage or exchange account(s). Unauthorized commercial rebroadcasting, public signal redistribution, third-party trade-copier syndication, or unlicensed PAMM/managed-account operation is prohibited and may result in license revocation (`REVOKED` kill-switch).
- **Tax & Regulatory Reporting Responsibility (Including Greek AADE):** Users retain sole responsibility for verifying local regulatory eligibility and accurately calculating, declaring, and remitting all applicable capital gains, income, and crypto-asset transaction taxes in their tax jurisdiction (including annual filings with the Independent Authority for Public Revenue — **AADE** in Greece, where applicable).

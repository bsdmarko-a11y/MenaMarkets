# Mena Markets — 8-Agent Team Build
Claude Code Agent Teams · Paste-in prompts · LISRC

Every step is a prompt you paste into Claude Code. Teaching point: **a real regulated online FX/CFD broker with five hard rules: no one trades before they pass KYC, every dollar is booked exactly once, prices and orders stay fast at a big news release, no retail client ever loses more than they deposited, and identity and bank data kept safe.**

Placeholders in [SQUARE BRACKETS] are for the real broker to fill in (regulator, licence number, legal entity, risk-warning percentage, fees). Never invent them.

## STEP 0 — Activate agent teams · paste in Claude Code

```
Enable agent teams for me. Add "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" to the env section of my Claude Code settings.json. Confirm when done and tell me to restart Claude Code.
```

→ Restart Claude Code, then continue.

## STEP 1 — Build with the team · paste in Claude Code

```
Create a team called MenaMarkets of eight teammates. This is a big, production-style build, so plan first and build second.

Goal: Build an online FX and CFD broker like the regulated brokers that serve traders across the Middle East and North Africa. A visitor reads about our services, compares account types, and opens an account. They upload their ID, pass a short trading-knowledge test, fund their wallet, and trade forex, bullion, and energies on our one trading platform, MenaTrader, on phone or desktop. They see live prices, open and close positions, set stop loss and take profit, and get in-app alerts for fills, margin calls, and withdrawals. Partners join our Introducing Broker (IB) program, share a referral link, and watch their clients and commissions grow. Staff run the broker from a back-office dashboard.

Use these business details everywhere, and leave every placeholder visible until the owner fills it in:
- Legal entity: [MENA MARKETS LEGAL ENTITY NAME], authorised and regulated by [REGULATOR NAME], licence no. [LICENCE NUMBER]. Registered office: [ADDRESS]
- Risk warning on every page and in the app footer: "CFDs are complex instruments and come with a high risk of losing money rapidly due to leverage. [XX]% of retail investor accounts lose money when trading CFDs with this provider. You should consider whether you understand how CFDs work and whether you can afford to take the high risk of losing your money."
- English and Arabic on every screen, with a proper right-to-left layout for Arabic

Services (one page each on the website):
- Trading on MenaTrader (web and mobile web), one platform only
- Islamic swap-free accounts with no overnight interest
- Market news, an economic calendar, and daily analysis
- Trading academy with beginner courses and a free demo account
- Multilingual client support (English and Arabic) through in-app chat
- Partnership: Introducing Broker program and an affiliate program

Products, all traded as CFDs:
- Forex: majors (EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD, USD/CAD, NZD/USD), minors, and exotics including USD/TRY, USD/ZAR, and EUR/TRY
- Bullion: gold (XAU/USD), silver (XAG/USD)
- Energies: Brent crude (UKOIL), WTI crude (USOIL), natural gas (NGAS)
- Each product has a contract-spec page: contract size, minimum lot, spread, commission, leverage, swap, and trading hours

Account types (compare them on one page, all values set in a single config file by compliance):
- Standard: minimum deposit [$100], spreads from [1.2] pips, no commission
- Raw: minimum deposit [$500], spreads from [0.0] pips, commission [$3.50] per lot per side
- Islamic: Standard or Raw conditions, swap-free, with an admin fee only where set in config
- Demo: [$10,000] virtual money, live prices, no deposit
- Retail leverage caps (placeholder defaults until the regulator's rules are confirmed): 1:30 major FX, 1:20 minor and exotic FX and gold, 1:10 silver and energies. Professional clients who qualify may get higher leverage set in config

The finished app has 8 main screens: markets and watchlist, order ticket, account types and sign-up, wallet, alerts panel, back-office dashboard, IB partner portal, and a hard-rules test report. Use one clean look across all of them: deep navy header, gold buttons, white cards, blue for Buy, red for Sell, and green, yellow, and red status labels.

The five hard rules every teammate must protect:
1. No one deposits more than a test amount or places a live trade until their ID and address are approved and they pass the appropriateness test. Every client gets the leverage caps for their client category, and no order can go above them
2. Book every deposit, withdrawal, trade profit or loss, and IB commission exactly once, in a ledger that never changes past entries. Client money stays separate from company money, and the ledger always adds up to the wallet balances
3. Stay fast at a big news release: stream prices to 5,000 traders at once and fill 500 orders a second, each in under 100 ms, without one order filled twice
4. Close positions automatically at the stop-out level, starting with the biggest loss, and warn at the margin-call level first. A retail client's balance never goes below zero: if a price gap takes it negative, reset it to zero automatically
5. Keep ID documents, bank details, and card details safe: encrypted, never in logs, and visible only to people who need them. Record every order, price, and change so the regulator can see exactly what happened

Agent 1 - Lead architect and compliance agent:
- Write ARCHITECTURE.md before anyone codes: services, data model, APIs, and how each hard rule is enforced
- Write COMPLIANCE.md listing every placeholder the owner must fill in, every risk warning, and every rule that comes from the regulator
- Split the work into clear parts so teammates never edit the same files
- Choose the tech stack: a web front end, a backend API, a database, a fast in-memory price cache, a live push channel for prices, and a background job runner with automatic retries. There is no mail server, so all alerts are in-app
- Review every teammate's work against the five hard rules and approve it before it is merged

Agent 2 - Front-end agent:
- Build the public website: home, services, products with contract specs, account types comparison, platform page, partnership page, legal documents, and the risk warning on every page
- Build sign-up with a short form, then the step-by-step onboarding from Agent 5
- Build the client portal: wallet, open a live or demo account, switch accounts, statements, and support chat
- Build MenaTrader screens: watchlist with live bid and ask, a price chart with timeframes from 1 minute to 1 month, an order ticket for market and pending orders with stop loss and take profit, open positions, pending orders, and history
- Add a notifications bell and panel that shows fills, margin calls, stop-outs, deposits, withdrawals, and KYC updates, updating without a page refresh
- Make every page work in English and Arabic (right to left), fast and easy to use on a phone, and usable with a screen reader

Agent 3 - Trading engine agent:
- Store instruments, contract specs, trading hours, accounts, orders, positions, and fills
- Build a price feed simulator that moves prices realistically, widens spreads at news, and can create a price gap on demand, behind one interface so a real liquidity feed can replace it later
- Apply the account type: mark-up spreads for Standard, raw spreads plus commission for Raw
- Fill market orders at the current price, and trigger pending orders, stop loss, and take profit when the price reaches them
- Work out margin, free margin, and margin level live. Warn at the margin-call level [100%] and close positions at the stop-out level [50%], biggest loss first
- Charge or pay swaps at the daily rollover, triple on [Wednesday], and skip swaps on Islamic accounts
- Apply negative balance protection after any gap, and record every price used for every fill

Agent 4 - Accounts and funding agent:
- Create trading accounts by type, currency (USD, EUR, AED), and leverage within the client's cap
- Build a wallet that funds and withdraws from trading accounts, with internal transfers between them
- Take card deposits through a payment provider in test mode, and record bank-wire deposits for staff to confirm
- Use an idempotency key so a double-click, a retry, or a dropped connection never deposits or withdraws twice
- Send withdrawals back to the same method the money came from, hold them for staff approval, and block them if they would leave open positions below margin
- Keep a double-entry ledger for client money, separate from company money, and reconcile it every night
- Create an in-app receipt for every deposit and withdrawal, and a monthly statement, downloadable as PDF

Agent 5 - Onboarding, KYC, and security agent:
- Create sign-up, login, and logout for clients, partners, and staff, with two-step login using an authenticator app (no email or SMS)
- Collect ID and proof of address uploads and send them to a compliance review queue
- Ask an appropriateness test about trading knowledge and experience, warn clients who fail, and keep them on demo
- Sort clients into retail or professional, and let a client apply for professional status with proof for staff to approve
- Show every risk disclosure and legal document, and record which version each client accepted
- Create roles for client, IB partner, support, dealer, compliance, finance, and admin
- Encrypt ID documents and bank details, never store full card numbers, and keep them out of logs and error messages
- Add rate limits on login and sign-up to stop bots, and record who looked at each client's data

Agent 6 - Partnership and IB agent:
- Build a partner sign-up for Introducing Brokers and affiliates, with KYC through Agent 5
- Give every partner a referral link and code, and link every client who signs up through it to that partner for good
- Pay IB rebates per lot traded, by product and account type, in a rebate plan set in config: [$X] per lot on FX, [$Y] on bullion, [$Z] on energies
- Support a two-level IB tree, so a master IB earns a share of their sub-IBs' rebates
- Pay affiliates a one-time CPA when a referred client makes a first deposit of at least [$X]
- Book every commission exactly once in the ledger, even if a trade is closed by stop-out or reopened after a fault
- Build the IB portal: referral link, clients, their deposits and volume, commission by day, and a withdraw-commission button
- Show partners only their own clients, and never show client ID documents or bank details

Agent 7 - Back-office and dealing dashboard agent:
- Build a dashboard for staff to see clients, accounts, deposits, withdrawals, and partners
- Build a compliance queue to approve or reject KYC, professional status requests, and new partners
- Build a finance queue to approve withdrawals and confirm bank wires
- Show the dealing desk live: open positions by product, total client exposure, margin levels close to stop-out, and largest traders
- Let staff edit spreads, commissions, leverage caps, swaps, and trading hours in config, with every change recorded
- Display deposits today, withdrawals today, trading volume in lots, new accounts, active traders, and IB commissions owed
- Allow staff to search any client by account number, name, partner, or date

Agent 8 - QA and load-test agent:
- Write automated tests for every hard rule
- Try to trade, deposit, and raise leverage with an account that has not passed KYC, and prove every attempt is blocked
- Fire 1,000 deposits and withdrawals with retries and double-clicks, kill the payment service halfway, and prove the ledger matches every wallet to the cent
- Run a news-release test: 5,000 traders streaming prices and 500 orders a second, and prove every order fills under 100 ms and none fills twice
- Gap the gold price 5% against 200 leveraged accounts, and prove every stop-out fired and no retail balance ended below zero
- Search the logs and the database for ID numbers, bank details, and card numbers in plain text and prove none are found
- Test every journey end to end on phone and desktop, in English and Arabic: sign up, pass KYC, deposit, trade, withdraw, and earn an IB commission
- Report bugs to the owning agent, re-test after the fix, and build a test report page that shows each of the five hard rules, what the test did, the result, and PASS or FAIL

Work through your shared task list and talk to each other directly. The lead architect approves each part. When it is done, give me a live demo: run the news-release test, gap the gold price, pay an IB commission, and show the five hard rules passing. Then tell me Mena Markets is fully built and working end to end.
```

## WHAT YOU WILL BUILD — the client screens (phone)

1 · Markets — Live bid and ask for FX, bullion, energies
2 · Order ticket — Leverage capped by client category
3 · Account types — Standard, Raw, Islamic, Demo
4 · Wallet — Every deposit booked exactly once
5 · Alerts panel — Margin call before stop-out, in-app only

## WHAT YOU WILL BUILD — the staff and partner screens (desktop)

6 · Back-office dashboard — Live exposure, KYC and withdrawal queues
7 · IB partner portal — Referral link, clients, rebates per lot
8 · Hard-rules test report — The live demo: all five hard rules PASS

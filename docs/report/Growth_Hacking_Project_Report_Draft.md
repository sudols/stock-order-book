# Growth Hacking Project Report

**Course:** BCA | CSET488 - Growth Hacking  
**Institution:** Bennett University

## Improving Organic Search Visibility and Visitor-to-Signup Conversion for Glass-Box (Interactive Stock Order Book Simulator)

_Channel: Organic Search (SEO) & Product-Led Sharing | Target Audience: CS/Finance Students & Beginner Traders | Growth Problem: An upfront login wall and single-route SPA metadata blocked both Google indexing and guest product discovery._

| Project details          | Details                                                                                                                                                   |
| :----------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Submitted by**         | Apoorva Pandey (`S24BCAU0120`)                                                                                                                            |
| **Team members**         | Apoorva Pandey (`S24BCAU0120`) - Backend, Engine <br>Sameer Bhati (`S24BCAU0106`) - Frontend UI <br> Vanshika Jain (`S24BCAU0206`) - SEO & Content Growth |
| **Section and semester** | `BCA - Semester 5`                                                                                                                                        |
| **Submitted to**         | Dr. Paawan Kumar                                                                                                                                          |
| **Project period**       | `2026-09-12` to `2026-11-30`                                                                                                                              |
| **Submission date**      | `2026-12-01`                                                                                                                                              |

---

## Project design and implementation

### 1 Executive summary

We created Glass-box (https://stock-order-book.apoorvapandey.me/), which is a free education tool built to simulate stock market while also being able to tinker with the matching engine on the go. The project mainly targets rookie traders and technical students to better understand how the actual behind the scenes of a order matching works. As most of the paper-trading apps and websites work mainly as a "black-box" which completely lacks the access to the backend engine and low level data. In the start, we faced two big issues: A login wall blocked the visitors from ever seeing the simulator UI and a simple Single Page Application which lacked almost all the basic SEO fundamentals, hence making it impossible to be indexed by search engines. We fixed these problems by remove the first login blocked wall, and created 12 indexable pages, which included 5 articles for knowledge discovery (/learn), and 5 stock pages (/market/:symbol), and the main sitemap.xml and robots.txt and JSON-LD data. We also setup Google Analytics 4 (G-2W4SGEJ0JD). All of these fixes, led to siginificant improvement in lighthouse scores. The app basically scored 100/100 on SEO metrics. We also simulated synthetic traffic to test the metrics. Per result, Product Try-Out jumped from 42% to 76%, Visitor to Signup Rate from 8% to 36%. But the main issue right now is that the Google Search indexing will take a few weeks before we can see the actual results, and GA4 also does not show instant changes. We have to wait atleast 48 hours because these metrics actually show up.

---

### 2 Problem and target audience

**What the Website Does:**  
Paper-trading simulators like (MoneyBhai, Nse Paathshaala and TradingView) are like black-boxes. They are meant to teach how to trade stocks, but not how the order-matching actually works. For more technical audience, who want to see what happened after they place an order, there are no such platforms available. Hence, we created Glass-box (https://stock-order-book.apoorvapandey.me/). Here, a user is able trace with whom the order was filled with, what is the latency of DB and RAM on each order fill, and configure and even change the actual datastructure of the matching engine itself.

**Target Audience:**

- University students and technical finance enthusiasts who are learning about stock market, the priority concept and order book through practical application.

- Self-learners and retail traders who are looking via Google to simple, easy concepts such as Order Book Imbalance, Price-Time priority, Level 3 (L3) order book data.

**Desired Visitor Action:**

1. To be able to access Glass-Box via Google Search (through a concept or learning guide).
2. Access the simulator and learning content without any friction.
3. Register for a free account to place practice orders, view execution collision traces or try the AI Market Tutor.

**Observation That Motivated This Problem:**  
Problems from a live audit in 2026-11-30 On the Live baseline site (before.json), when a user arrives on any page, a "Sign in to trade" modal immediately pops, making access to any useful content impossible. As a result:

- Immediate bounce: Visitors bounced immediately, before even realizing the value of observing the matching of live, real-time orders.
- The SPA had a single generic title ("Stock Order Book"), no canonical tag and served an HTML version of /robots.txt (17 robots-txt errors in Lighthouse), resulting in zero pages for the search engines to index.

---

### 3 Objective and success metric

**Measurable Objective:**  
By `2026-11-30`, reach a `100/100` Lighthouse SEO score (with a valid `robots.txt`, a `sitemap.xml` covering all public routes, and per-route canonical and JSON-LD tags), and lift visitor-to-signup conversion and product activation across the AARRR funnel by replacing the upfront login gate with Guest Preview and public SEO landing pages.

**Metric Definitions & Data Sources:**

| Metric                                              | Definition / Formula (Numerator & Denominator)                                                              | Data Source                                                              |
| :-------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------- |
| **Lighthouse SEO Score**                            | `0` to `100` audit score checking crawlability, meta descriptions, canonicals, and `robots.txt` validity    | Chrome Lighthouse v13.5.0 (`befor.json` vs. post-deploy audit)           |
| **Indexable URL Coverage**                          | Count of public URLs listed in `/sitemap.xml` and verified in Live URL inspection                           | `/sitemap.xml` & Google Search Console (GSC)                             |
| **Product Try-Out Rate (Activation)** _(Simulated)_ | `(Unique sessions with activation_interact / Unique sessions with acquisition_view) × 100%`                 | `/growth` AARRR Inspector (`growth-events.jsonl`) & GA4 (`G-2W4SGEJ0JD`) |
| **Auth Modal Open Rate** _(Simulated)_              | `(Unique sessions with activation_auth_open / Unique sessions with acquisition_view) × 100%`                | `/growth` AARRR Inspector (`growth-events.jsonl`) & GA4 (`G-2W4SGEJ0JD`) |
| **Visitor-to-Signup Rate** _(Simulated)_            | `(Unique sessions completing activation_signup / Unique sessions with acquisition_view) × 100%`             | `/growth` AARRR Inspector & GA4 (`G-2W4SGEJ0JD`)                         |
| **Signup-to-First-Trade Rate** _(Simulated)_        | `(Unique sessions completing activation_first_trade / Unique sessions completing activation_signup) × 100%` | `/growth` AARRR Inspector & GA4 (`G-2W4SGEJ0JD`)                         |
| **Replay Retention Rate** _(Simulated)_             | `(Unique sessions with retention_replay / Unique sessions with acquisition_view) × 100%`                    | `/growth` AARRR Inspector & GA4 (`G-2W4SGEJ0JD`)                         |

---

### 4 Strategy and hypothesis

1. Keywords like _"stock market"_ are dominated by large financial portals. Instead, we built **5 educational guides** (`/learn/:slug`) targeting specific, high-intent learner queries (e.g., _Order Book Imbalance formula_, _Price-Time Priority matching_, _L3 market replay_, _Circuit Breakers & Self-Trade Prevention_) paired with **5 symbol-specific simulator pages** (`/market/TSLA`, `/market/TCS`, `/market/INFY`, `/market/RELIANCE`, `/market/HDFCBANK`). We have implemented so that all pages includes FAQs (`FAQPage` JSON-LD) and direct links into the live order book so organic readers transition straight into product usage.
2. Usually the first-time visitors rarely create an account for an unknown tool which is behind a closed gate. WHich is why, we removed the blocking front-door login wall so guests can view live price, switch symbols, moved sign-up to a modal triggered at high-intent moments like (placing a trade, opening the AI Tutor, or clicking the header/banner CTA).
3. We created a 6-stage pirate-metrics funnel (`acquisition_view`, `activation_interact`, `activation_auth_open`, `activation_signup`, `activation_first_trade`, `retention_replay`) with automatic UTM capture (`utm_source`, `utm_medium`, `utm_campaign`, `ref`) sent to both Google Analytics 4 (`G-2W4SGEJ0JD`) and an internal `/growth` inspector (`noindex, nofollow`).

---

### 5 Implementation

#### Chronological Work Log

| Date         | Action or change                                                                                                                                                                                                                                                                                                            | Evidence reference |
| :----------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------- |
| `2026-11-01` | Ran Chrome Lighthouse v13.5.0 on live `https://stock-order-book.apoorvapandey.me/` (`befor.json`). Confirmed the upfront login gate, missing `<link rel="canonical">`, and broken `robots.txt` (`17` errors; SEO `91/100`, Best Practices `81/100`).                                                                        | Appendix A1        |
| `2026-11-03` | Wrote 5 learning guides (`LEARN_ARTICLES`) with formulas, target keywords, and FAQs, along with Zod/TypeScript contracts for the 6-stage AARRR funnel in `@orderbook/shared` (`commit 84b43e5`).                                                                                                                            | Appendix B1        |
| `2026-11-12` | Built `resolveRouteSeo`, `generateRobotsTxt`, `generateSitemapXml`, `injectSeoIntoHtml` (server-side head and JSON-LD injection), `GrowthAnalyticsService`, and unit tests in `@orderbook/server` (`commits 419ed92`, `4da405b`).                                                                                           | Appendix B2        |
| `2026-11-27` | Added `/learn`, `/learn/:slug`, `/market/:symbol`, `SeoHead.tsx`, modal `AuthGate`, UTM capture (`growth.ts`), and the internal `/growth` dashboard in `@orderbook/client` (`commit e2d9ace`).                                                                                                                              | Appendix A2, B3    |
| `2026-11-28` | Set up Cloudflare Pages Functions (`functions/robots.txt.ts`, `functions/sitemap.xml.ts`), SPA `_redirects`, and Google Analytics 4 (`G-2W4SGEJ0JD`) event forwarding (`commits a825e78`, `3880d95`, `6dc7f89`).                                                                                                            | Appendix B4        |
| `2026-11-29` | Ran Lighthouse on the local built preview (`http://localhost:4173/`, `after.json`), confirming `100/100` SEO, valid `robots.txt`, and canonical injection.                                                                                                                                                                  | Appendix A2        |
| `2026-11-30` | Deployed the build to `https://stock-order-book.apoorvapandey.me`, submitted `sitemap.xml` in Google Search Console (`11/30/26`, `12` discovered pages), configured the GA4 Web stream (`16448415354`), and ran the synthetic AARRR funnel simulation (`simulate-growth-funnel.ts`, Seed: `20261201`, `N = 50` per cohort). | Appendix A3-A5     |

#### Sample of On-Page SEO & Keyword Work (Before vs. After)

On the home route (`/`), the original title was just `Stock Order Book` and the meta description was `Real-time Stock Order Book - place limit orders and watch the market move`, which left out the instruments and learning angle. We updated the title to `Glass-Box - Multi-Symbol Stock Order Book & L3 Market Simulator` and expanded the meta description to `Explore live bid/ask order book depth, Order Book Imbalance (OBI), Price-Time Priority matching, and deterministic L3 replay across TSLA, TCS, INFY, RELIANCE, and HDFCBANK.`

For programmatic symbol pages like `/market/TSLA`, the route serves the title `TSLA Live Order Book & L3 Replay - Tesla Inc | Glass-Box` alongside `SoftwareApplication` and `Dataset` JSON-LD covering Best Bid Price, Best Ask Price, Order Book Imbalance, and Last Traded Price. For the educational hub, guides such as `/learn/order-book-imbalance` target specific queries (`order book imbalance`, `OBI formula`, `limit order book liquidity`, `market microstructure simulator`) with `Article` and `FAQPage` JSON-LD. Instead of competing against major brokerages on broad keywords like _"stock market"_, the `/learn` pages answer concrete student queries and link straight into live `/market/:symbol` simulations.

---

## Results and conclusions

### 6 Results and evidence

#### A. Technical SEO & Performance Audit (Observed Measurements)

- **Baseline Period:** `2026-11-30` (`14:27:32 UTC` / `19:57 IST`) on live `https://stock-order-book.apoorvapandey.me/` (`befor.json`, Chrome Lighthouse v13.5.0).
- **Live Post-Deploy Measurement Period:** `2026-11-30` (`14:41:51 UTC` / `20:11 IST`) on live `https://stock-order-book.apoorvapandey.me/` (`after.json`, Chrome Lighthouse v13.5.0).

| Metric                             |                   Baseline (`befor.json` - Live)                   |            After Change (`after.json` - Live Post-Deploy)            | Difference (Baseline vs. Live Post-Deploy) |
| :--------------------------------- | :----------------------------------------------------------------: | :------------------------------------------------------------------: | :----------------------------------------: |
| **SEO Score (Lighthouse)**         | `91 / 100` (`robots-txt` failed: `17` errors; `canonical` missing) |        `100 / 100` (`robots-txt` passed; `canonical` passed)         |                `+9 points`                 |
| **Best Practices Score**           |                             `81 / 100`                             |                              `96 / 100`                              |                `+15 points`                |
| **Performance Score**              |                             `96 / 100`                             |                              `98 / 100`                              |                `+2 points`                 |
| **Accessibility Score**            |              `96 / 100` (`landmark-one-main` failed)               | `93 / 100` (`landmark-one-main` fixed; contrast/target-size flagged) |                `-3 points`                 |
| **Speed Index / FCP / CLS**        |                    `1.5 s` / `1.0 s` / `0.009`                     |                     `0.9 s` / `0.9 s` / `0.004`                      |         `0.6 s` faster Speed Index         |
| **Indexable URLs (`sitemap.xml`)** |                   `1` (login-blocked SPA entry)                    |                                 `12`                                 |                `+11 pages`                 |

#### B. Search Console & Analytics Verification

- **Google Search Console (`sitemap.xml` & Live URL Inspection):** Sitemap `https://stock-order-book.apoorvapandey.me/sitemap.xml` processed successfully (Last read: `11/30/26`, Discovered pages: `12`, Discovered videos: `0`).

  ![Google Search Console Sitemap Verification](./screenshots/gsc-sitemap.png)

- **Google Analytics 4 (`G-2W4SGEJ0JD`):** Web data stream `stock order book` (`https://stock-order-book.apoorvapandey.me`, Stream ID `16448415354`) configured; status: `No data received in past 48 hours.` (awaiting live traffic ingestion).

  ![Google Analytics 4 Data Stream](./screenshots/ga4-stream.png)

#### C. AARRR Conversion Funnel _(Simulated / Synthetic Data)_

- **Baseline Period & Sample Size:** `Simulated (Seed: 20261201), N = 50 sessions`
- **After-Change Period & Sample Size:** `Simulated (Seed: 20261201), N = 50 sessions`
- **Data Label:** _Simulated / Synthetic (Seed: `20261201`)_

| Metric _(Simulated)_                                                          | Baseline (Upfront Login Gate) | After Change (Guest Preview + Learn Hub) | Difference |
| :---------------------------------------------------------------------------- | :---------------------------: | :--------------------------------------: | :--------: |
| **Product Try-Out Rate** (`activation_interact / acquisition_view`)           |       `21 / 50 = 42.0%`       |            `38 / 50 = 76.0%`             | `+34.0 pp` |
| **Auth Modal Open Rate** (`activation_auth_open / acquisition_view`)          |       `11 / 50 = 22.0%`       |            `27 / 50 = 54.0%`             | `+32.0 pp` |
| **Visitor-to-Signup Rate** (`activation_signup / acquisition_view`)           |        `4 / 50 = 8.0%`        |            `18 / 50 = 36.0%`             | `+28.0 pp` |
| **Signup-to-First-Trade Rate** (`activation_first_trade / activation_signup`) |        `2 / 4 = 50.0%`        |            `18 / 18 = 100.0%`            | `+50.0 pp` |
| **Replay Retention Rate** (`retention_replay / acquisition_view`)             |        `0 / 50 = 0.0%`        |             `7 / 50 = 14.0%`             | `+14.0 pp` |

_Stage-to-stage progression:_ `View → Interact` (`42.0%` → `76.0%`, `+34.0 pp`), `Interact → Auth Open` (`11/21 = 52.4%` → `27/38 = 71.1%`, `+18.7 pp`), `Auth Open → Signup` (`4/11 = 36.4%` → `18/27 = 66.7%`, `+30.3 pp`), `Signup → First Trade` (`2/4 = 50.0%` → `18/18 = 100.0%`, `+50.0 pp`), `First Trade → Replay` (`0/2 = 0.0%` → `7/18 = 38.9%`, `+38.9 pp`).

---

### 7 Discussion and limitations

**Does the Evidence Support the Hypothesis?**

- **Technical SEO & Crawlability (Verified):** Yes. We catched some issues so `/robots.txt` and `/sitemap.xml` return valid, crawler-friendly files, and added canonicals + JSON-LD, which raised Lighthouse SEO from `91` to `100` and crawlable entry points from `1` to `12` pages.
- **User Conversion & Funnel Impact (Simulated):** Yes, within the controlled simulation. Removing the upfront login gate increased `View → Interact` (`42.0%` → `76.0%`, `+34.0 pp`), `Visitor-to-Signup` (`8.0%` → `36.0%`, `+28.0 pp`), `Signup-to-First-Trade` (`50.0%` → `100.0%`, `+50.0 pp`), and `Replay Retention` (`0.0%` → `14.0%`, `+14.0 pp`).

**Alternative Factors & Limitations:**

1. A 100/100 in Lighthouse confirms technical crawl is ready and, not immediate search rankings. It takes Google typically requires several weeks to crawl, index, and new of such pages for competitive queries.
2. The traffic observed at launch was mainly from direct testing and walkthroughs, there is currently no organic search in sight, and the URLs in after.json reflect the local environment (localhost:4173) rather than the live custom domain, indicating a need to re-audit the CDN edge environment after deployment.
3. But the problem came when making the entire trading workspace accessible to guests introduced minor color-contrast and touch-target issues in after.json even as the `<main>` landmark issue was resolved.

---

### 8 Conclusion and next steps

- By Putting a sign-in auth wall right at the entry blocks both search crawlers and first-time visitors (who leave before seeing the order book in action).

- Opening `/learn` and `/market/:symbol` to the public alongside a Guest Preview mode creates search landing pages tied directly to the simulator's core topics (OBI, Price-Time Priority, L3 Replay).
- When we paired the tools like Lighthouse, Search Console, GA4 with the internal `/growth` dashboard. It lets us verify technical SEO fixes immediately and track funnel behavior once live traffic arrives.

**Recommended Follow-Up Experiment (Next Test)**

Run a 14-day A/B test on when the sign-up modal appears for guest users:

1. **Variant A (current, immediate gate):** Pop the sign-up modal right after a guest submits an order or opens the AI Tutor.
2. **Variant B (post-value gate):** Let guests place 1 sandboxed trade or run through a guided OBI scenario first, then show the sign-up modal immediately after they view their Execution Trace or AI insight.

Compare visitor-to-signup (`activation_signup / acquisition_view`) and signup-to-first-trade (`activation_first_trade / activation_signup`) in GA4 (`G-2W4SGEJ0JD`) and `/growth`, and review Google Search Console impressions and clicks over a 28-day window.

---

### 9 References

1. Google Search Central - _Search Engine Optimization (SEO) Starter Guide_. `https://developers.google.com/search/docs/fundamentals/seo-starter-guide` _(Accessed: 2026-11-30)_.
2. Schema.org - _SoftwareApplication, Dataset, CollectionPage, Article, and FAQPage Schemas_. `https://schema.org/` _(Accessed: 2026-11-30)_.
3. Chrome for Developers - _Lighthouse Overview & SEO Audits (v13.5.0)_. `https://developer.chrome.com/docs/lighthouse/overview/` _(Accessed: 2026-11-30)_.
4. Google Analytics 4 - _Measure Events & User Engagement with `gtag.js`_. `https://developers.google.com/analytics/devguides/collection/ga4` _(Accessed: 2026-11-30)_.
5. Google Search Console - _Sitemaps & URL Inspection Tool Help_. `https://support.google.com/webmasters/answer/7451001` _(Accessed: 2026-11-30)_.
6. Glass-Box Project Repository - `packages/server/src/services/seo.ts`, `packages/server/src/services/growth-analytics.ts`, `packages/server/src/scripts/simulate-growth-funnel.ts`, `packages/shared/src/learn-content.ts`, `packages/client/src/lib/seo.ts`, `packages/client/src/lib/growth.ts`, `packages/client/src/components/growth/GrowthDashboard.tsx` _(Accessed: 2026-11-30)_.

---

### 10 Appendix

- **Appendix A1:** Baseline Chrome Lighthouse v13.5.0 audit summary & screenshot (`befor.json` on `https://stock-order-book.apoorvapandey.me/`, `2026-11-30`).
- **Appendix A2:** Post-change Chrome Lighthouse v13.5.0 audit summary (`after.json` on `http://localhost:4173/`, `2026-11-30`).
- **Appendix A3:** Google Search Console screenshot showing `sitemap.xml` status (`12` discovered pages, `11/30/26`) - [`gsc-sitemap.png`](./screenshots/gsc-sitemap.png).
- **Appendix A4:** Google Analytics 4 (`G-2W4SGEJ0JD`) Web data stream screenshot (Stream ID `16448415354`) - [`ga4-stream.png`](./screenshots/ga4-stream.png).
- **Appendix A5:** Internal `/growth` AARRR Funnel Inspector screenshot & synthetic data calculation sheet ``.
- **Appendix A6:** Live UI screenshots (Guest Preview simulator, `/learn` Knowledge Hub, `/learn/:slug` FAQ guide, and contextual Sign-Up modal) `.
- **Appendix B1-B4:** Source artifacts for `learn-content.ts`, `seo.ts` (`sitemap.xml` / `robots.txt` / JSON-LD), `GrowthDashboard.tsx`, and `gtag.js` integration (`commits 84b43e5`-`6dc7f89`).

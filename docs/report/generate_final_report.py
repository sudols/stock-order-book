import os
import re
import subprocess


CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def load_svg(diagrams_dir: str, filename: str) -> str:
    path = os.path.join(diagrams_dir, filename)
    with open(path, "r", encoding="utf-8") as f:
        svg = f.read().strip()
    return svg


def extract_pdf_pages_via_swift(pdf_path: str) -> list[str]:
    """Use built-in macOS PDFKit via Swift to extract text per page for TOC numbering."""
    swift_code = """
import Foundation
import PDFKit

let args = CommandLine.arguments
guard args.count > 1 else { exit(1) }
let url = URL(fileURLWithPath: args[1])
guard let doc = PDFDocument(url: url) else { exit(2) }
for i in 0..<doc.pageCount {
    let text = doc.page(at: i)?.string ?? ""
    print("===PAGE_BREAK_MARKER===")
    print(text)
}
"""
    proc = subprocess.run(
        ["swift", "-", pdf_path],
        input=swift_code,
        text=True,
        capture_output=True,
        check=True,
    )
    raw_pages = proc.stdout.split("===PAGE_BREAK_MARKER===\n")
    return [p for p in raw_pages[1:]]


def create_report_html(diagrams_dir: str, page_numbers=None) -> str:
    if page_numbers is None:
        page_numbers = {
            1: "3",
            2: "3",
            3: "5",
            4: "7",
            5: "8",
            6: "10",
            7: "13",
            8: "13",
        }

    toc_items = [
        (1, "Executive Summary & Problem Statement"),
        (2, "System Requirements Specification & UML Diagrams"),
        (3, "Conceptual Design: Entity-Relationship (ER) Model"),
        (4, "Logical Design: Relational Schema Architecture"),
        (5, "Normalization Section (Step-by-Step Proof to BCNF)"),
        (6, "Physical Implementation (DDL & ACID Triggers)"),
        (7, "Execution Snapshots (CLI & Output Captures)"),
        (8, "Conclusion & Future Enhancements"),
    ]

    toc_rows_html = ""
    for num, title in toc_items:
        p_val = page_numbers.get(num, "...")
        toc_rows_html += f"""
        <div class="toc-line">
          <span class="toc-num">{num:02d}.</span>
          <span class="toc-title">{title}</span>
          <span class="toc-leader"></span>
          <span class="toc-page">Page {p_val}</span>
        </div>"""

    svg_use_case = load_svg(diagrams_dir, "uml-use-case.svg")
    svg_sequence = load_svg(diagrams_dir, "uml-sequence-settlement.svg")
    svg_er = load_svg(diagrams_dir, "er-diagram.svg")
    svg_uml_schema = load_svg(diagrams_dir, "uml-schema-diagram.svg")
    svg_schema = load_svg(diagrams_dir, "relational-schema.svg")

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Glass-Box: DBMS Final Project Report</title>
<style>
@page {{
  size: A4;
  margin: 16mm 16mm 16mm 16mm;
  @top-left {{ content: normal; }}
  @top-right {{ content: normal; }}
  @top-center {{ content: normal; }}
  @bottom-left {{
    content: "Glass-Box: Multi-Symbol Order Book & Transaction Simulator — DBMS Project Report";
    font-size: 7.5pt;
    font-family: Arial, Helvetica, sans-serif;
    color: #555555;
  }}
  @bottom-center {{ content: normal; }}
  @bottom-right {{
    content: "Page " counter(page);
    font-size: 8pt;
    font-family: Arial, Helvetica, sans-serif;
    color: #000000;
  }}
}}

@page cover-page {{
  size: A4;
  margin: 20mm 18mm 18mm 18mm;
  @top-left {{ content: normal; }}
  @top-right {{ content: normal; }}
  @top-center {{ content: normal; }}
  @bottom-left {{ content: normal; }}
  @bottom-center {{ content: normal; }}
  @bottom-right {{ content: normal; }}
}}

@page index-page {{
  size: A4;
  margin: 18mm 18mm 18mm 18mm;
  @top-left {{ content: normal; }}
  @top-right {{ content: normal; }}
  @top-center {{ content: normal; }}
  @bottom-left {{ content: normal; }}
  @bottom-center {{ content: normal; }}
  @bottom-right {{
    content: "Page 2";
    font-size: 8pt;
    font-family: Arial, Helvetica, sans-serif;
    color: #000000;
  }}
}}

* {{
  box-sizing: border-box;
  border-radius: 0 !important;
}}

body {{
  font-family: Arial, Helvetica, sans-serif;
  color: #000000;
  line-height: 1.42;
  font-size: 8.8pt;
  margin: 0;
  padding: 0;
  background: #ffffff;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}}

/* ================= COVER PAGE ================= */
.cover-container {{
  page: cover-page;
  page-break-after: always;
  height: 100%;
  min-height: 248mm;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: #ffffff;
}}

.cover-header {{
  border-bottom: 2px solid #000000;
  padding-bottom: 10px;
}}

.inst-name {{
  font-size: 15pt;
  font-weight: bold;
  letter-spacing: 0.5px;
  color: #000000;
  text-transform: uppercase;
  margin: 0 0 3px 0;
}}

.inst-sub {{
  font-size: 10pt;
  font-weight: bold;
  color: #000000;
  text-transform: uppercase;
  margin: 0 0 2px 0;
}}

.inst-dept {{
  font-size: 9pt;
  color: #333333;
  margin: 0;
}}

.cover-body {{
  margin: auto 0;
  padding: 10px 0;
}}

.milestone-tag {{
  font-size: 9pt;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #000000;
  border: 1px solid #000000;
  padding: 4px 10px;
  display: inline-block;
  margin-bottom: 14px;
}}

.project-title {{
  font-size: 24pt;
  font-weight: bold;
  color: #000000;
  line-height: 1.15;
  margin: 0 0 8px 0;
}}

.project-subtitle {{
  font-size: 11pt;
  color: #333333;
  line-height: 1.35;
  margin: 0 0 16px 0;
}}

.project-abstract-box {{
  border: 1px solid #000000;
  padding: 9px 12px;
  font-size: 8.5pt;
  color: #000000;
  line-height: 1.42;
  margin-bottom: 16px;
  background: #ffffff;
}}

.cover-footer {{
  border-top: 1px solid #000000;
  padding-top: 8px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 8pt;
  color: #333333;
}}

/* ================= INDEX / TOC PAGE ================= */
.index-container {{
  page: index-page;
  page-break-after: always;
}}

.section-header-title {{
  font-size: 13pt;
  font-weight: bold;
  color: #000000;
  margin: 0 0 2px 0;
  text-transform: uppercase;
  border-bottom: 2px solid #000000;
  padding-bottom: 4px;
}}

.section-header-sub {{
  font-size: 8.5pt;
  color: #444444;
  margin: 4px 0 10px 0;
}}

.toc-list {{
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 12px;
}}

.toc-line {{
  display: flex;
  align-items: baseline;
  padding: 6px 2px;
  font-size: 9.2pt;
  color: #000000;
}}

.toc-num {{
  width: 26px;
  font-weight: bold;
  color: #000000;
}}

.toc-title {{
  font-weight: normal;
  color: #000000;
}}

.toc-leader {{
  flex-grow: 1;
  border-bottom: 1px dotted #888888;
  margin: 0 8px;
  position: relative;
  top: -3px;
}}

.toc-page {{
  font-weight: bold;
  color: #000000;
  font-size: 8.8pt;
  white-space: nowrap;
}}

/* ================= CONTENT PAGES ================= */
.content-section {{
  margin-bottom: 11px;
}}

.page-break-before {{
  break-before: page;
  page-break-before: always;
}}

.sec-title {{
  font-size: 10pt;
  font-weight: bold;
  color: #000000;
  margin: 10px 0 5px 0;
  padding-bottom: 2px;
  border-bottom: 1.5px solid #000000;
  break-after: avoid;
  page-break-after: avoid;
  text-transform: uppercase;
}}

.sub-title {{
  font-size: 9pt;
  font-weight: bold;
  color: #000000;
  margin: 7px 0 3px 0;
  break-after: avoid;
  page-break-after: avoid;
}}

p {{
  margin: 0 0 5px 0;
  color: #000000;
  text-align: justify;
  font-size: 8.6pt;
  line-height: 1.42;
}}

ul, ol {{
  margin: 0 0 6px 0;
  padding-left: 18px;
  color: #000000;
  font-size: 8.6pt;
  line-height: 1.4;
}}

li {{
  margin-bottom: 2.5px;
}}

/* Tables */
table.excel-table {{
  width: 100%;
  border-collapse: collapse;
  font-size: 8pt;
  margin: 6px 0 9px 0;
  border: 1px solid #000000;
  background: #ffffff;
}}

table.excel-table tr {{
  break-inside: avoid;
  page-break-inside: avoid;
}}

table.excel-table th {{
  background-color: #f2f2f2;
  color: #000000;
  font-weight: bold;
  border: 1px solid #7f7f7f;
  padding: 4px 6px;
  text-align: left;
  font-size: 8pt;
}}

table.excel-table td {{
  border: 1px solid #bfbfbf;
  padding: 3.5px 6px;
  color: #000000;
  vertical-align: top;
  line-height: 1.35;
}}

/* Code & Monospace */
code {{
  font-family: 'Courier New', Courier, monospace;
  font-size: 7.9pt;
  background: #f9f9f9;
  border: 1px solid #cccccc;
  color: #000000;
  padding: 0 3px;
}}

pre.code-block {{
  font-family: 'Courier New', Courier, monospace;
  font-size: 7.2pt;
  line-height: 1.25;
  background: #fafafa;
  border: 1px solid #7f7f7f;
  border-left: 3px solid #000000;
  padding: 4px 7px;
  margin: 4px 0 5px 0;
  white-space: pre-wrap;
  word-break: break-word;
  break-inside: avoid;
  page-break-inside: avoid;
}}

.note-box {{
  border: 1px solid #000000;
  background: #f9f9f9;
  padding: 6px 10px;
  margin: 6px 0 8px 0;
  font-size: 8.4pt;
  line-height: 1.38;
  break-inside: avoid;
  page-break-inside: avoid;
}}

.diagram-box {{
  border: 1px solid #7f7f7f;
  padding: 6px;
  margin: 6px 0 8px 0;
  background: #ffffff;
  text-align: center;
  break-inside: avoid;
  page-break-inside: avoid;
}}

.diagram-caption {{
  font-size: 8pt;
  font-style: italic;
  color: #333333;
  margin-top: 4px;
  text-align: center;
}}
</style>
</head>
<body>

<!-- ================= PAGE 1: COVER PAGE ================= -->
<div class="cover-container">
  <div class="cover-header">
    <div class="inst-name">Bennett University</div>
    <div class="inst-sub">School of Computer Science Engineering &amp; Technology (SCSET)</div>
    <div class="inst-dept">Bachelor of Computer Applications (BCA) &bull; Database Management Systems (DBMS) Major Project Report</div>
  </div>

  <div class="cover-body">
    <div class="milestone-tag">Database Management Systems (DBMS) &mdash; Academic Project Report</div>
    <h1 class="project-title">Glass-Box</h1>
    <div class="project-subtitle">Multi-Symbol Stock Order Book &amp; ACID Transaction Simulator</div>

    <div class="project-abstract-box">
      <strong>Executive Overview:</strong> Glass-Box is a relational database-backed stock order book and trade settlement simulator built using <strong>PostgreSQL 16</strong>. Unlike simple paper-trading apps that store balances in loose variables or unnormalized logs, Glass-Box enforces <strong>Boyce-Codd Normal Form (BCNF)</strong> across 8 core tables, protects concurrent trades using <code>REPEATABLE READ</code> isolation with <code>SELECT ... FOR UPDATE</code> row locking, and guarantees financial balance integrity using a database-level double-entry ledger trigger.
    </div>

    <table class="excel-table">
      <thead>
        <tr>
          <th style="width: 32%;">Project Attribute</th>
          <th style="width: 68%;">Specification Details</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Target RDBMS</strong></td>
          <td>PostgreSQL 16 (ACID Compliant, Row-Level Locking, PL/pgSQL Triggers)</td>
        </tr>
        <tr>
          <td><strong>Normalization Standard</strong></td>
          <td>Third Normal Form (3NF) &amp; Boyce-Codd Normal Form (BCNF)</td>
        </tr>
        <tr>
          <td><strong>Academic Program</strong></td>
          <td>Bachelor of Computer Applications (BCA) &mdash; SCSET, Bennett University</td>
        </tr>
      </tbody>
    </table>

    <table class="excel-table" style="margin-top: 12px;">
      <thead>
        <tr>
          <th style="width: 32%;">Roll Number</th>
          <th style="width: 38%;">Student Name</th>
          <th style="width: 30%;">Primary Focus</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>S24BCAU0120</strong></td>
          <td>Apoorva Pandey</td>
          <td>Order Matching Engine &amp; Atomic Settlement Logic</td>
        </tr>
        <tr>
          <td><strong>S24BCAU0106</strong></td>
          <td>Sameer Bhati</td>
          <td>PostgreSQL Schema, Ledger Triggers &amp; Dashboard UI</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="cover-footer">
    <div>School of Computer Science Engineering &amp; Technology (SCSET), Bennett University</div>
    <div>Greater Noida, Uttar Pradesh, India</div>
  </div>
</div>

<!-- ================= PAGE 2: INDEX / TABLE OF CONTENTS ================= -->
<div class="index-container">
  <div class="section-header-title">Table of Contents</div>
  <div class="section-header-sub">DBMS Final Project Report Index &mdash; Glass-Box</div>

  <div class="toc-list">
    {toc_rows_html}
  </div>

  <div class="note-box" style="margin-top: 24px;">
    <strong>Report Compliance Summary:</strong> This report covers the complete database design lifecycle for Glass-Box: problem statement and data anomalies, functional and non-functional requirements, UML use case and sequence diagrams, conceptual Entity-Relationship (ER) model, logical relational schema, formal step-by-step normalization from UNF to BCNF, physical PostgreSQL DDL and triggers, and live database execution snapshots.
  </div>
</div>

<!-- ================= CONTENT PAGES ================= -->
<div class="content-container">

  <!-- SECTION 1 -->
  <div class="content-section" id="sec-1">
    <div class="sec-title">1. Executive Summary &amp; Problem Statement</div>
    <p>
      In a stock trading simulator, users place buy and sell orders for shares, and matched orders transfer cash from buyers to sellers while moving shares from sellers to buyers. When this data is stored in flat files, spreadsheets, or poorly structured tables, the database quickly runs into serious data anomalies:
    </p>
    <ul>
      <li><strong>Update Anomalies:</strong> Storing company details (such as stock name or tick size) inside every order row means updating a stock's base price or tick size requires changing thousands of order rows. Missing even one row creates inconsistent data.</li>
      <li><strong>Insertion Anomalies:</strong> In a combined flat table, a new stock symbol or a newly registered student account cannot be added cleanly unless an order or trade has already taken place.</li>
      <li><strong>Deletion Anomalies:</strong> Deleting a cancelled order or a user's last trade from a flat table can accidentally wipe out the stock symbol's reference details or the user's portfolio balance record.</li>
      <li><strong>Concurrency &amp; Balance Errors:</strong> Simply running <code>balance = balance - amount</code> without database locks allows two simultaneous trades to overwrite each other, leading to negative cash balances or missing shares.</li>
    </ul>
    <p>
      <strong>Glass-Box</strong> solves these problems through a clean, BCNF-compliant PostgreSQL 16 database architecture. It separates users, stocks, cash portfolios, share holdings, orders, trades, ledger entries, and sequential event logs into 8 structured tables protected by constraints, row locks, and database triggers.
    </p>
  </div>

  <!-- SECTION 2 -->
  <div class="content-section" id="sec-2">
    <div class="sec-title">2. System Requirements Specification &amp; UML Diagrams</div>

    <div class="sub-title">2.1 Functional Requirements</div>
    <ol>
      <li><strong>User &amp; Role Management:</strong> Register system users (<code>STUDENT</code>, <code>INSTRUCTOR</code>, <code>AUDITOR</code>) with unique usernames and email addresses.</li>
      <li><strong>Stock Symbol Configuration:</strong> Store tradable stock instruments (<code>TCS</code>, <code>INFY</code>, <code>RELIANCE</code>, <code>HDFCBANK</code>, <code>TSLA</code>) along with tick size, lot size, base price, and price band limits.</li>
      <li><strong>Portfolio &amp; Share Custody:</strong> Track each user's available cash (<code>cash_balance</code>) and cash reserved for open buy orders (<code>locked_cash</code>), as well as owned and locked shares per stock symbol.</li>
      <li><strong>Order Placement &amp; Lifecycle Tracking:</strong> Record <code>BUY</code> and <code>SELL</code> orders (<code>LIMIT</code> or <code>MARKET</code>), track initial vs. remaining quantity, and update order statuses (<code>PENDING</code>, <code>RESTING</code>, <code>PARTIALLY_FILLED</code>, <code>FILLED</code>, <code>CANCELLED</code>).</li>
      <li><strong>Atomic Trade Execution:</strong> Pair matching buy and sell orders into immutable <code>trades</code> records while updating buyer and seller balances together in a single transaction.</li>
      <li><strong>Double-Entry Ledger &amp; Event Log:</strong> Record balanced debit and credit rows in <code>ledger_entries</code> for every trade, and append sequential order events to <code>market_events_wal</code> so open state can be restored after a restart.</li>
    </ol>

    <div class="sub-title">2.2 Non-Functional Requirements</div>
    <ul>
      <li><strong>Concurrency &amp; Isolation:</strong> Trade settlement runs under PostgreSQL <code>REPEATABLE READ</code> isolation using pessimistic row-level locks (<code>SELECT ... FOR UPDATE</code>). Locks on user rows are always acquired in sorted UUID order so concurrent trades cannot cause deadlocks or lost updates.</li>
      <li><strong>Data Integrity &amp; Auditability:</strong> Database <code>CHECK</code> constraints block negative cash or negative share counts. Immutable timestamps (<code>created_at</code>, <code>placed_at</code>, <code>executed_at</code>) and a deferred trigger ensure every transaction balances debits and credits exactly.</li>
    </ul>

    <div class="sub-title">2.3 UML Use Case &amp; Transaction Sequence Diagrams</div>
    <p>
      Figures 1 and 2 show the main actors interacting with the database and the step-by-step transactional flow when a trade settles in PostgreSQL.
    </p>
    <div class="diagram-box">
      {svg_use_case}
      <div class="diagram-caption">Figure 1: UML Use Case Diagram for Glass-Box Database Operations</div>
    </div>
    <div class="diagram-box">
      {svg_sequence}
      <div class="diagram-caption">Figure 2: UML Sequence Diagram for Atomic Trade Settlement in PostgreSQL</div>
    </div>
  </div>

  <!-- SECTION 3 -->
  <div class="content-section page-break-before" id="sec-3">
    <div class="sec-title">3. Conceptual Design: Entity-Relationship (ER) Model</div>
    <p>
      The conceptual schema models <strong>8 core entities</strong> capturing 1:1 and 1:N relationships across user accounts, stock metadata, order tracking, trade settlement, and audit logs.
    </p>
    <div class="diagram-box">
      {svg_er}
      <div class="diagram-caption">Figure 3: Conceptual Entity-Relationship (ER) Diagram for Glass-Box</div>
    </div>

    <div class="sub-title">3.1 UML Schema Diagram (Conceptual Class &amp; Entity Model)</div>
    <p>
      Figure 4 presents the UML Schema Diagram for the 8 entities, illustrating attribute data types, key stereotypes (<code>&#123;PK&#125;</code>, <code>&#123;FK&#125;</code>, <code>&#123;UQ&#125;</code>), database invariants, composition relationships, and multiplicities across user accounts, stocks, orders, trades, and ledger entries.
    </p>
    <div class="diagram-box">
      {svg_uml_schema}
      <div class="diagram-caption">Figure 4: UML Schema Diagram (Classes, Attributes, Invariants &amp; Multiplicities) for Glass-Box</div>
    </div>
  </div>

  <!-- SECTION 4 -->
  <div class="content-section page-break-before" id="sec-4">
    <div class="sec-title">4. Logical Design: Relational Schema Architecture</div>
    <p>
      Converting the conceptual ER model into a relational schema maps every entity to a PostgreSQL table, resolves many-to-many user stock ownership through <code>securities_holdings</code>, and enforces strict referential rules:
    </p>
    <ul>
      <li><strong>Referential Integrity Actions:</strong> User-owned tables (<code>portfolios</code>, <code>securities_holdings</code>, <code>orders</code>, <code>trades</code>) use <code>ON DELETE CASCADE</code> on <code>user_id</code>, whereas references to <code>symbols(symbol_id)</code> use <code>ON DELETE RESTRICT</code> so a stock with active holdings, orders, or historical trades cannot be deleted accidentally.</li>
      <li><strong>Uniqueness Keys:</strong> Composite uniqueness <code>UNIQUE(user_id, symbol_id)</code> on <code>securities_holdings</code> ensures a user can never have duplicate holding rows for the same stock. <code>UNIQUE(user_id)</code> on <code>portfolios</code> enforces strict 1:1 cash custody.</li>
      <li><strong>B-Tree Performance Indexes:</strong> Indexes on <code>orders(symbol_id, status)</code>, <code>trades(symbol_id)</code>, <code>ledger_entries(transaction_id)</code>, and <code>market_events_wal(symbol_id, sequence_no)</code> speed up order book queries, trade history lookups, and ledger audits.</li>
    </ul>

    <div class="diagram-box">
      {svg_schema}
      <div class="diagram-caption">Figure 5: Logical Relational Schema Diagram with Primary Keys (PK), Foreign Keys (FK), and Cardinalities</div>
    </div>
  </div>

  <!-- SECTION 5 -->
  <div class="content-section page-break-before" id="sec-5">
    <div class="sec-title">5. Normalization Section (Step-by-Step Proof to BCNF)</div>
    <p>
      To verify that the database design is free from update, insertion, and deletion anomalies, we trace the formal normalization of an unnormalized trading log relation (<code>UNF_TRADING_LOG</code>) step-by-step through 1NF, 2NF, 3NF, and Boyce-Codd Normal Form (BCNF).
    </p>

    <div class="sub-title">5.1 Step 0: Unnormalized Form (UNF)</div>
    <p>
      Suppose we initially store user details, stock rules, placed orders, and all matched trades inside one combined flat record:
    </p>
    <pre class="code-block">UNF_TRADING_LOG(order_id, placed_at, side, order_type, order_price, initial_qty, user_id, username, email, role, cash_balance, symbol_id, company_name, tick_size, base_price, {{(trade_id, counter_order_id, counter_user_id, counter_username, exec_price, exec_qty, executed_at)}})</pre>
    <p>
      <strong>Structural Anomaly:</strong> A single order can be filled across multiple smaller trades. Storing <code>&#123;(trade_id, counter_order_id, ..., executed_at)&#125;</code> as a repeating list inside one row violates domain atomicity, making SQL joins and indexing impossible.
    </p>

    <div class="sub-title">5.2 Step 1: First Normal Form (1NF)</div>
    <p>
      <strong>Rule:</strong> Remove all repeating groups so every column holds a single atomic value, and form a composite key <code>(order_id, trade_id)</code> for the flattened rows.
    </p>
    <pre class="code-block">TRADING_1NF(order_id, trade_id, placed_at, side, order_type, order_price, initial_qty, user_id, username, email, role, cash_balance, symbol_id, company_name, tick_size, base_price, counter_order_id, counter_user_id, counter_username, exec_price, exec_qty, executed_at)</pre>
    <p><strong>Identified Functional Dependencies (FDs) in <code>TRADING_1NF</code>:</strong></p>
    <ul>
      <li><strong>FD<sub>1</sub>:</strong> <code>&#123;order_id, trade_id&#125; &rarr; &#123;exec_price, exec_qty, executed_at&#125;</code> (Full key dependency)</li>
      <li><strong>FD<sub>2</sub>:</strong> <code>&#123;trade_id&#125; &rarr; &#123;exec_price, exec_qty, executed_at, counter_order_id, counter_user_id&#125;</code> (Partial dependency on key subset)</li>
      <li><strong>FD<sub>3</sub>:</strong> <code>&#123;order_id&#125; &rarr; &#123;placed_at, side, order_type, order_price, initial_qty, user_id, symbol_id&#125;</code> (Partial dependency on key subset)</li>
      <li><strong>FD<sub>4</sub>:</strong> <code>&#123;user_id&#125; &rarr; &#123;username, email, role&#125;</code> (Transitive dependency via <code>user_id</code>)</li>
      <li><strong>FD<sub>5</sub>:</strong> <code>&#123;username&#125; &rarr; &#123;user_id, email, role&#125;</code> and <code>&#123;email&#125; &rarr; &#123;user_id, username, role&#125;</code> (Alternate candidate keys)</li>
      <li><strong>FD<sub>6</sub>:</strong> <code>&#123;user_id&#125; &rarr; &#123;cash_balance&#125;</code> (Portfolio balance separated into 1:1 custody table)</li>
      <li><strong>FD<sub>7</sub>:</strong> <code>&#123;symbol_id&#125; &rarr; &#123;company_name, tick_size, base_price&#125;</code> (Transitive dependency via <code>symbol_id</code>)</li>
    </ul>

    <div class="sub-title">5.3 Step 2: Second Normal Form (2NF)</div>
    <p>
      <strong>Rule:</strong> A table is in 2NF if it is in 1NF and contains <strong>no partial dependencies</strong> (no non-key attribute depends on only part of a composite candidate key). Splitting along FD<sub>2</sub> and FD<sub>3</sub> separates orders from executed trades:
    </p>
    <ol>
      <li><code>ORDERS_2NF(order_id, placed_at, side, order_type, order_price, initial_qty, user_id, username, email, role, cash_balance, symbol_id, company_name, tick_size, base_price)</code></li>
      <li><code>TRADES_2NF(trade_id, buy_order_id, sell_order_id, buyer_id, seller_id, symbol_id, exec_price, exec_qty, executed_at)</code></li>
    </ol>

    <div class="sub-title">5.4 Step 3: Third Normal Form (3NF)</div>
    <p>
      <strong>Rule:</strong> A table is in 3NF if it is in 2NF and has <strong>no transitive dependencies</strong> (non-key attributes must depend only on the key, not on another non-key attribute). In <code>ORDERS_2NF</code>, <code>order_id &rarr; user_id &rarr; username, email, role</code> and <code>order_id &rarr; symbol_id &rarr; company_name, tick_size, base_price</code> are transitive chains. Removing them produces clean independent tables:
    </p>
    <ol>
      <li><code>USERS(user_id, username, email, role, created_at)</code></li>
      <li><code>PORTFOLIOS(portfolio_id, user_id, cash_balance, locked_cash, updated_at)</code></li>
      <li><code>SYMBOLS(symbol_id, company_name, tick_size, lot_size, base_price, circuit_limit_pct, is_halted)</code></li>
      <li><code>SECURITIES_HOLDINGS(holding_id, user_id, symbol_id, quantity, locked_quantity, updated_at)</code></li>
      <li><code>ORDERS(order_id, user_id, symbol_id, side, order_type, price, initial_quantity, remaining_quantity, status, placed_at)</code></li>
      <li><code>TRADES(trade_id, buy_order_id, sell_order_id, buyer_id, seller_id, symbol_id, price, quantity, taker_side, executed_at)</code></li>
    </ol>

    <div class="sub-title">5.5 Step 4: Boyce-Codd Normal Form (BCNF) Verification</div>
    <p>
      <strong>Definition:</strong> A table is in BCNF if for every non-trivial functional dependency <code>X &rarr; Y</code>, <code>X</code> is a <strong>superkey</strong> of that table. Extending the same design rule to our ledger and event log tables verifies that all 8 tables satisfy BCNF:
    </p>
    <table class="excel-table">
      <thead>
        <tr>
          <th style="width: 19%;">Relation</th>
          <th style="width: 39%;">Non-Trivial Functional Dependencies</th>
          <th style="width: 24%;">Candidate Keys</th>
          <th style="width: 18%;">BCNF Status</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>users</strong></td>
          <td><code>user_id &rarr; &#123;username, email, role&#125;</code><br><code>username &rarr; &#123;user_id, email, role&#125;</code><br><code>email &rarr; &#123;user_id, username, role&#125;</code></td>
          <td><code>&#123;user_id&#125;</code>, <code>&#123;username&#125;</code>, <code>&#123;email&#125;</code></td>
          <td><strong>BCNF Verified</strong> (All determinants are candidate keys)</td>
        </tr>
        <tr>
          <td><strong>symbols</strong></td>
          <td><code>symbol_id &rarr; &#123;company_name, tick_size, lot_size, base_price, circuit_limit_pct, is_halted&#125;</code></td>
          <td><code>&#123;symbol_id&#125;</code></td>
          <td><strong>BCNF Verified</strong></td>
        </tr>
        <tr>
          <td><strong>portfolios</strong></td>
          <td><code>portfolio_id &rarr; &#123;user_id, cash_balance, locked_cash&#125;</code><br><code>user_id &rarr; &#123;portfolio_id, cash_balance, locked_cash&#125;</code></td>
          <td><code>&#123;portfolio_id&#125;</code>, <code>&#123;user_id&#125;</code></td>
          <td><strong>BCNF Verified</strong> (<code>user_id</code> has UNIQUE index)</td>
        </tr>
        <tr>
          <td><strong>securities_holdings</strong></td>
          <td><code>holding_id &rarr; &#123;user_id, symbol_id, quantity, locked_quantity&#125;</code><br><code>&#123;user_id, symbol_id&#125; &rarr; &#123;holding_id, quantity, locked_quantity&#125;</code></td>
          <td><code>&#123;holding_id&#125;</code>,<br><code>&#123;user_id, symbol_id&#125;</code></td>
          <td><strong>BCNF Verified</strong> (Composite UNIQUE key)</td>
        </tr>
        <tr>
          <td><strong>orders</strong></td>
          <td><code>order_id &rarr; &#123;user_id, symbol_id, side, order_type, price, initial_quantity, remaining_quantity, status, placed_at&#125;</code></td>
          <td><code>&#123;order_id&#125;</code></td>
          <td><strong>BCNF Verified</strong></td>
        </tr>
        <tr>
          <td><strong>trades</strong></td>
          <td><code>trade_id &rarr; &#123;buy_order_id, sell_order_id, buyer_id, seller_id, symbol_id, price, quantity, taker_side, executed_at&#125;</code></td>
          <td><code>&#123;trade_id&#125;</code></td>
          <td><strong>BCNF Verified</strong></td>
        </tr>
        <tr>
          <td><strong>ledger_entries</strong></td>
          <td><code>entry_id &rarr; &#123;transaction_id, account_id, account_type, symbol_id, debit, credit, created_at&#125;</code></td>
          <td><code>&#123;entry_id&#125;</code></td>
          <td><strong>BCNF Verified</strong></td>
        </tr>
        <tr>
          <td><strong>market_events_wal</strong></td>
          <td><code>event_id &rarr; &#123;symbol_id, event_type, payload, sequence_no, created_at&#125;</code><br><code>sequence_no &rarr; &#123;event_id, symbol_id, event_type, payload, created_at&#125;</code></td>
          <td><code>&#123;event_id&#125;</code>,<br><code>&#123;sequence_no&#125;</code></td>
          <td><strong>BCNF Verified</strong> (<code>sequence_no</code> has UNIQUE index)</td>
        </tr>
      </tbody>
    </table>
    <div class="note-box">
      <strong>Normalization Proof Conclusion:</strong> Every table in Glass-Box satisfies the formal BCNF condition (for every non-trivial dependency <code>X &rarr; Y</code>, <code>X</code> is a superkey). Separating <code>symbols</code> and <code>users</code> prevents update anomalies, while splitting <code>portfolios</code> and <code>securities_holdings</code> allows registering users and stocks before any orders are placed. The decomposition is both <strong>lossless-join</strong> (via primary/foreign key joins) and <strong>dependency-preserving</strong>.
    </div>
  </div>

  <!-- SECTION 6 -->
  <div class="content-section page-break-before" id="sec-6">
    <div class="sec-title">6. Physical Implementation (DDL &amp; ACID Triggers)</div>

    <div class="sub-title">6.1 Core Schema Definition Language (PostgreSQL 16)</div>
    <p>
      The physical schema is deployed in PostgreSQL 16 using strict column types (<code>NUMERIC</code> for currency to avoid floating-point rounding errors), <code>CHECK</code> constraints, foreign keys, and B-Tree indexes. Below are the 8 core table definitions from the database migration script:
    </p>
    <pre class="code-block">-- 1. Master User &amp; Instrument Tables + Cash/Share Custody Tables
CREATE TABLE "users" (
  "user_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "username" varchar(50) NOT NULL UNIQUE,
  "email" varchar(255) NOT NULL UNIQUE,
  "role" varchar(20) DEFAULT 'STUDENT' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "users_role_check" CHECK ("role" IN ('STUDENT', 'INSTRUCTOR', 'AUDITOR'))
);

CREATE TABLE "symbols" (
  "symbol_id" varchar(10) PRIMARY KEY NOT NULL,
  "company_name" varchar(255) NOT NULL,
  "tick_size" numeric(6, 2) DEFAULT '0.05' NOT NULL CHECK ("tick_size" &gt; 0),
  "lot_size" integer DEFAULT 1 NOT NULL CHECK ("lot_size" &gt; 0),
  "base_price" numeric(12, 2) NOT NULL CHECK ("base_price" &gt; 0),
  "circuit_limit_pct" numeric(4, 2) DEFAULT '10.00' NOT NULL CHECK ("circuit_limit_pct" &gt;= 0),
  "is_halted" boolean DEFAULT false NOT NULL
);

CREATE TABLE "portfolios" (
  "portfolio_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL UNIQUE REFERENCES "users"("user_id") ON DELETE CASCADE,
  "cash_balance" numeric(15, 2) DEFAULT '0.00' NOT NULL CHECK ("cash_balance" &gt;= 0),
  "locked_cash" numeric(15, 2) DEFAULT '0.00' NOT NULL CHECK ("locked_cash" &gt;= 0),
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "securities_holdings" (
  "holding_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("user_id") ON DELETE CASCADE,
  "symbol_id" varchar(10) NOT NULL REFERENCES "symbols"("symbol_id") ON DELETE RESTRICT,
  "quantity" integer DEFAULT 0 NOT NULL CHECK ("quantity" &gt;= 0),
  "locked_quantity" integer DEFAULT 0 NOT NULL CHECK ("locked_quantity" &gt;= 0),
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "securities_holdings_user_symbol_unique" UNIQUE("user_id", "symbol_id")
);</pre>

    <pre class="code-block">-- 2. Order Lifecycle, Trade Execution, Double-Entry Ledger &amp; Event Log Tables
CREATE TABLE "orders" (
  "order_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("user_id") ON DELETE CASCADE,
  "symbol_id" varchar(10) NOT NULL REFERENCES "symbols"("symbol_id") ON DELETE RESTRICT,
  "side" varchar(4) NOT NULL CHECK ("side" IN ('BUY', 'SELL')),
  "order_type" varchar(10) NOT NULL CHECK ("order_type" IN ('LIMIT', 'MARKET')),
  "price" numeric(12, 2),
  "initial_quantity" integer NOT NULL CHECK ("initial_quantity" &gt; 0),
  "remaining_quantity" integer NOT NULL CHECK ("remaining_quantity" &gt;= 0),
  "status" varchar(20) DEFAULT 'PENDING' NOT NULL
    CHECK ("status" IN ('PENDING', 'RESTING', 'PARTIALLY_FILLED', 'FILLED', 'CANCELLED')),
  "placed_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "trades" (
  "trade_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "buy_order_id" uuid NOT NULL REFERENCES "orders"("order_id") ON DELETE CASCADE,
  "sell_order_id" uuid NOT NULL REFERENCES "orders"("order_id") ON DELETE CASCADE,
  "buyer_id" uuid NOT NULL REFERENCES "users"("user_id") ON DELETE CASCADE,
  "seller_id" uuid NOT NULL REFERENCES "users"("user_id") ON DELETE CASCADE,
  "symbol_id" varchar(10) NOT NULL REFERENCES "symbols"("symbol_id") ON DELETE RESTRICT,
  "price" numeric(12, 2) NOT NULL CHECK ("price" &gt; 0),
  "quantity" integer NOT NULL CHECK ("quantity" &gt; 0),
  "taker_side" varchar(4) NOT NULL CHECK ("taker_side" IN ('BUY', 'SELL')),
  "executed_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "ledger_entries" (
  "entry_id" bigserial PRIMARY KEY NOT NULL,
  "transaction_id" uuid NOT NULL,
  "account_id" uuid NOT NULL,
  "account_type" varchar(20) NOT NULL CHECK ("account_type" IN ('CASH', 'SECURITIES')),
  "symbol_id" varchar(10) REFERENCES "symbols"("symbol_id") ON DELETE RESTRICT,
  "debit" numeric(15, 2) DEFAULT '0.00' NOT NULL CHECK ("debit" &gt;= 0),
  "credit" numeric(15, 2) DEFAULT '0.00' NOT NULL CHECK ("credit" &gt;= 0),
  "description" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "market_events_wal" (
  "event_id" bigserial PRIMARY KEY NOT NULL,
  "symbol_id" varchar(10) NOT NULL REFERENCES "symbols"("symbol_id") ON DELETE RESTRICT,
  "event_type" varchar(20) NOT NULL CHECK ("event_type" IN ('ORDER_PLACED', 'MATCH', 'CANCEL')),
  "payload" jsonb NOT NULL,
  "sequence_no" bigint NOT NULL UNIQUE,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);</pre>

    <div class="sub-title">6.2 Automated Double-Entry Ledger Verification Trigger &amp; Row Locking</div>
    <p>
      To guarantee that money and shares are never created or lost during a trade, every settlement inserts balanced debit and credit entries sharing a <code>transaction_id</code>. A deferred PostgreSQL <code>CONSTRAINT TRIGGER</code> checks at commit time that <code>SUM(debit) = SUM(credit)</code>; if they differ by even one paisa, the entire transaction rolls back automatically.
    </p>
    <pre class="code-block">CREATE OR REPLACE FUNCTION check_ledger_transaction_balance()
RETURNS TRIGGER AS $$
DECLARE
  v_tx_id UUID;
  v_debit_sum NUMERIC(15, 2);
  v_credit_sum NUMERIC(15, 2);
BEGIN
  IF TG_OP = 'DELETE' THEN v_tx_id := OLD.transaction_id;
  ELSE v_tx_id := NEW.transaction_id;
  END IF;

  SELECT COALESCE(SUM(debit), 0.00), COALESCE(SUM(credit), 0.00)
  INTO v_debit_sum, v_credit_sum
  FROM ledger_entries WHERE transaction_id = v_tx_id;

  IF v_debit_sum &lt;&gt; v_credit_sum THEN
    RAISE EXCEPTION 'Double-entry ledger invariant violation: Transaction % is unbalanced (Debits: %, Credits: %, Discrepancy: %)',
      v_tx_id, v_debit_sum, v_credit_sum, (v_debit_sum - v_credit_sum)
      USING ERRCODE = '23514';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trigger_check_ledger_balance
AFTER INSERT OR UPDATE OR DELETE ON ledger_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_ledger_transaction_balance();</pre>
    <p>
      During trade settlement, the backend opens a <code>REPEATABLE READ</code> transaction and runs <code>SELECT ... FOR UPDATE</code> on the buyer and seller rows in <code>portfolios</code> and <code>securities_holdings</code> sorted alphabetically by <code>user_id</code>. Sorting lock requests prevents circular-wait deadlocks when two trades involve overlapping users at the exact same moment.
    </p>
  </div>

  <!-- SECTION 7 -->
  <div class="content-section page-break-before" id="sec-7">
    <div class="sec-title">7. Execution Snapshots (CLI &amp; Output Captures)</div>
    <p>
      The following snapshots were captured directly against the live populated <code>glassbox</code> PostgreSQL 16 database using the <code>psql</code> command-line client.
    </p>

    <div class="sub-title">7.1 Snapshot 1: Multi-Table Symbol Trading Volume &amp; Double-Entry Audit</div>
    <pre class="code-block">glassbox=# SELECT s.symbol_id AS symbol, s.company_name,
         COUNT(t.trade_id) AS total_trades,
         COALESCE(SUM(t.quantity), 0) AS shares_traded,
         ROUND(COALESCE(AVG(t.price), s.base_price), 2) AS avg_trade_price,
         COALESCE(SUM(t.price * t.quantity), 0.00) AS total_turnover
FROM symbols s
LEFT JOIN trades t ON s.symbol_id = t.symbol_id
GROUP BY s.symbol_id, s.company_name, s.base_price
ORDER BY total_trades DESC;

  symbol  |         company_name          | total_trades | shares_traded | avg_trade_price | total_turnover 
----------+-------------------------------+--------------+---------------+-----------------+----------------
 TCS      | Tata Consultancy Services Ltd |         4335 |         35237 |         3500.63 |   123350835.00
 TSLA     | Tesla Inc                     |         1043 |          9062 |          197.19 |     1786983.85
 INFY     | Infosys Ltd                   |         1040 |          8867 |         1499.63 |    13297529.05
 HDFCBANK | HDFC Bank Ltd                 |          951 |          7847 |         1599.73 |    12552946.30
 RELIANCE | Reliance Industries Ltd       |          950 |          8019 |         2503.40 |    20074844.10
(5 rows)

glassbox=# SELECT SUM(debit) AS total_debits, SUM(credit) AS total_credits,
         (SUM(debit) - SUM(credit)) AS net_discrepancy
FROM ledger_entries;

 total_debits | total_credits | net_discrepancy 
--------------+---------------+-----------------
 171132170.30 |  171132170.30 |            0.00
(1 row)</pre>

    <div class="sub-title">7.2 Snapshot 2: ACID Trigger Enforcement on Unbalanced Ledger Entry</div>
    <pre class="code-block">glassbox=# BEGIN;
INSERT INTO ledger_entries (transaction_id, account_id, account_type, symbol_id, debit, credit, description)
VALUES ('11111111-1111-1111-1111-111111111111', (SELECT user_id FROM users LIMIT 1),
        'CASH', NULL, 5000.00, 0.00, 'Unbalanced test entry');
COMMIT;

BEGIN
INSERT 0 1
ERROR:  Double-entry ledger invariant violation: Transaction 11111111-1111-1111-1111-111111111111 is unbalanced (Debits: 5000.00, Credits: 0.00, Discrepancy: 5000.00)
CONTEXT:  PL/pgSQL function check_ledger_transaction_balance() line 21 at RAISE</pre>

    <div class="sub-title">7.3 Snapshot 3: Constraint Enforcement on Duplicate Holdings &amp; Negative Balance</div>
    <pre class="code-block">glassbox=# INSERT INTO securities_holdings (user_id, symbol_id, quantity, locked_quantity)
VALUES ((SELECT user_id FROM users WHERE username = 'apoorva'), 'TCS', 50, 0);

ERROR:  duplicate key value violates unique constraint "securities_holdings_user_symbol_unique"
DETAIL:  Key (user_id, symbol_id)=(592e4779-ee2b-4255-99e5-9dc04505dc89, TCS) already exists.

glassbox=# UPDATE portfolios SET cash_balance = -100.00
WHERE user_id = (SELECT user_id FROM users WHERE username = 'apoorva');

ERROR:  new row for relation "portfolios" violates check constraint "portfolios_cash_balance_check"
DETAIL:  Failing row contains (cf1eb7bb-ff21-44b5-9b6d-4e14273f6414, 592e4779-ee2b-4255-99e5-9dc04505dc89, -100.00, 0.00, ...).</pre>
  </div>

  <!-- SECTION 8 -->
  <div class="content-section" id="sec-8">
    <div class="sec-title">8. Conclusion &amp; Future Enhancements</div>
    <p>
      The Glass-Box DBMS architecture demonstrates how formal relational modeling and Boyce-Codd Normal Form decomposition prevent update, insertion, and deletion anomalies in a multi-symbol stock trading simulator. By combining normalized tables with strict <code>CHECK</code> constraints, composite unique keys, deterministic row-level locking (<code>SELECT ... FOR UPDATE</code>), and a deferred PL/pgSQL double-entry ledger trigger, the database guarantees that cash and share balances remain consistent across thousands of concurrent trades without relying solely on application code.
    </p>
    <p>
      <strong>Future Scope:</strong> As trade volume grows over long simulation runs, the schema can be extended with date-based range partitioning on <code>trades(executed_at)</code> and <code>market_events_wal(created_at)</code> to keep queries fast, along with read-only SQL database views for instructor grading and automated student lab audits.
    </p>
  </div>

</div>
</body>
</html>"""
    return html


def main():
    report_dir = os.path.dirname(os.path.abspath(__file__))
    diagrams_dir = os.path.join(report_dir, "diagrams")
    html_path = os.path.join(report_dir, "final_report.html")
    pdf_path = os.path.join(report_dir, "Glass-Box-DBMS-Final-Report.pdf")

    print("Generating Pass 1 HTML...")
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(create_report_html(diagrams_dir))

    cmd = [
        CHROME_BIN,
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--user-data-dir=/tmp/chrome-headless-pdf",
        "--no-pdf-header-footer",
        f"--print-to-pdf={pdf_path}",
        f"file://{html_path}",
    ]
    print("Compiling Pass 1 PDF with Google Chrome...")
    subprocess.run(cmd, check=True)

    print("Compiling final PDF with Google Chrome...")
    subprocess.run(cmd, check=True)
    print(f"Done! PDF saved at {pdf_path} ({os.path.getsize(pdf_path)} bytes)")


if __name__ == "__main__":
    main()

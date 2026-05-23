# Matching Engine Logic

The engine performs transaction matching by applying configurable tolerances, normalization strategies, and a deterministic multi-pass pairing algorithm to align records across user and exchange datasets.

## Data Normalization

Raw financial exports vary in nomenclature. The matching engine applies normalization layers before running comparison checks.

### 1. Asset Alias Normalization
To prevent mismatches due to minor naming variances, the engine filters asset strings case-insensitively and maps common aliases to standardized codes:

| Input Asset (Case-Insensitive) | Normalized Code |
| ------------------------------ | --------------- |
| `bitcoin`, `BTC`               | `BTC`           |
| `ethereum`, `ether`, `ETH`     | `ETH`           |
| `solana`, `SOL`                | `SOL`           |
| `tether`, `USDT`               | `USDT`          |
| `polygon`, `MATIC`             | `MATIC`         |
| `chainlink`, `LINK`            | `LINK`          |

*Any unmapped asset symbol is trimmed and converted to uppercase.*

### 2. Type Perspective Mapping
A cryptocurrency transfer represents a single event viewed from two opposite perspectives. The engine matches identical transaction types exactly, but also resolves inverse type perspectives:

| User Type perspective | Valid Mapped Exchange Type | Result |
| --------------------- | -------------------------- | ------ |
| `BUY`                 | `BUY`                      | Match  |
| `SELL`                | `SELL`                     | Match  |
| `TRANSFER_OUT`        | `TRANSFER_IN`              | Match  |
| `TRANSFER_IN`         | `TRANSFER_OUT`             | Match  |

---

## Tolerance Formulations

Reconciliation tolerances are configured dynamically at runtime. The engine uses two core mathematical check bounds:

### 1. Timestamp Tolerance
The absolute time difference between the user transaction $T_U$ and the exchange transaction $T_E$ must fall within the configured limit:

$$|T_U - T_E| \le \text{TIMESTAMP TOLERANCE SECONDS}$$

*Default limit: 300 seconds (5 minutes).*

### 2. Quantity Tolerance
The absolute percentage difference in quantity is computed relative to the user's reported quantity $Q_U$. The difference must fall within the configured percentage limit:

$$\text{Diff Percentage} = \frac{|Q_U - Q_E|}{Q_U} \times 100$$

$$\text{Diff Percentage} \le \text{QUANTITY TOLERANCE PCT}$$

*Default limit: 0.01% (corresponding to a delta of 0.0001).*

---

## The Multi-Pass Pairing Algorithm

To prevent double-matching and ensure stable matching clusters, the reconciliation service evaluates transactions in four sequential passes.

```
                    Valid Ingested Transactions
                                │
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │ PASS 1: Perfect Matching                                    │
 │ Pairs entries meeting strict Asset, Type, Time, and Qty    │
 │ tolerances. If multiple exist, picks smallest time delta.   │
 └─────────────────────────────────────────────────────────────┘
                                │
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │ PASS 2: Proximity & Conflict Detection                      │
 │ Evaluates remaining unmatched rows. Pairs entries that      │
 │ match in Asset/Type within a 1-hour proximity window, but    │
 │ exceed tight Time or Qty tolerances.                        │
 └─────────────────────────────────────────────────────────────┘
                                │
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │ PASS 3 & 4: Unmatched & Flagged Gathering                   │
 │ Consolidates remaining valid unpaired records and invalid   │
 │ ingestion items into unmatched side-only results.           │
 └─────────────────────────────────────────────────────────────┘
```

### Pass 1: Perfect Matching
- Iterates through the list of valid, unmatched user transactions.
- Searches the valid exchange dataset for candidates that:
  - Match on normalized Asset and equivalent Type.
  - Fall within the tight time tolerance limit.
  - Fall within the tight quantity percentage delta limit.
- If multiple candidates are found, they are sorted by smallest time difference first, then quantity difference.
- The best candidate is paired, and both records are marked as matched to prevent duplicate reuse.

### Pass 2: Proximity & Conflict Detection
- Evaluates the remaining valid unmatched user transactions.
- Searches for unmatched exchange transactions that:
  - Match on normalized Asset and equivalent Type.
  - Fall within the broader proximity window limit (default: 3600s / 1 hour).
- If a candidate is located, they are paired as `Conflicting`. The reason field logs the exact delta to assist in manual ledger auditing (e.g. `"Conflict: Quantity diff is 0.0333% (limit is 0.01%)"`).
- Both records are marked as processed.

### Pass 3 & 4: Unmatched Gathering
- **User Unmatched**: Any remaining valid user records are registered as `unmatched_user` with the reason `"No matching transaction found on exchange side within proximity window"`. All flagged invalid/duplicate user entries are appended here with their specific ingestion log details.
- **Exchange Unmatched**: Any remaining valid exchange records are registered as `unmatched_exchange` with the reason `"No matching transaction found on user side within proximity window"`. All flagged invalid/duplicate exchange entries are appended here.

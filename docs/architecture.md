# Architecture & Database Design

This document details the high-level design, data flow, collection structures, and lifecycle of the Transaction Reconciliation Engine.

## How It Works (High Level)

```mermaid
graph TD
    A["CSV Inputs<br/>user_transactions.csv<br/>exchange_transactions.csv"] -->|POST /reconcile| B["Express API Server"]
    B -->|Ingestion Service| C["Validation Layer"]
    C -->|Store raw + flags| D[("MongoDB Storage<br/>(Transactions Collection)")]
    D -->|Query valid rows| E["Matching Engine"]
    E -->|Run multi-pass matching| F["Reconciliation Service"]
    F -->|Write pairing results| G[("MongoDB Storage<br/>(Results Collection)")]
    G -->|Stream CSV| H["CSV Exporter"]
```

1. **Ingestion Request**: An API client uploads two CSV files (or triggers the preloaded fallback files) via `POST /reconcile` with optional tolerances.
2. **Ingestion & Validation**:
   - The engine parses raw records using a streaming parser.
   - Every record undergoes schema validation (valid type, positive quantity, parsable ISO timestamp).
   - Duplicate ID detection caches transaction IDs per source within the run.
   - All records are saved in the `transactions` collection. Invalid records are marked as `isValid = false` and enriched with a list of validation errors instead of being discarded.
3. **Reconciliation**:
   - The engine retrieves all valid, non-duplicate transactions for the active run.
   - The multi-pass matching matching service isolates perfect pairings and marks near-misses as conflicts.
   - Leftover records (both valid unmatched and invalid ingested rows) are consolidated.
   - The pairings and reasons are saved in the `reconciliation_results` collection, and the `reconciliation_runs` document is updated with aggregate metrics.
4. **Report Export**:
   - Clients request the completed audit sheet via `GET /report/:runId`.
   - The export service joins the pairings side-by-side and outputs a detailed JSON payload or streams a standardized CSV file.

---

## Database Schema Design

The engine models relationships across three key MongoDB collections using strict indexes for rapid multi-key scans.

### 1. Reconciliation Runs (`reconciliation_runs`)

Stores configuration metadata and summary statistics for every historical run.

```typescript
{
  _id: ObjectId,                        // Unique Run identifier
  status: String,                       // "processing" | "completed" | "failed"
  createdAt: Date,                      // Execution timestamp
  completedAt: Date,                    // Completion timestamp
  config: {
    timestampToleranceSeconds: Number,   // Allowed timestamp delta
    quantityTolerancePct: Number,        // Allowed quantity percentage delta
    proximityWindowSeconds: Number       // Maximum time distance for conflicts
  },
  summary: {
    totalUserRows: Number,
    totalExchangeRows: Number,
    validUserRows: Number,
    validExchangeRows: Number,
    invalidUserRows: Number,
    invalidExchangeRows: Number,
    matchedCount: Number,
    conflictingCount: Number,
    unmatchedUserCount: Number,
    unmatchedExchangeCount: Number
  },
  errorDetail: String                   // Populated if execution encounters an uncaught error
}
```

### 2. Transactions (`transactions`)

Contains every parsed record from the raw input streams. Acts as an immutable ledger for the run.

```typescript
{
  _id: ObjectId,                        // Database identifier
  runId: ObjectId,                      // Reference to reconciliation_runs
  source: String,                       // "user" | "exchange"
  transactionId: String,                // Original identifier (e.g. USR-001, EXC-1001)
  rawTimestamp: String,                 // Raw string from CSV
  timestamp: Date,                      // Parsed ISO date (null if invalid)
  rawType: String,                      // Raw type string from CSV
  type: String,                         // Normalized type: BUY, SELL, TRANSFER_IN, TRANSFER_OUT
  rawAsset: String,                     // Raw asset string from CSV
  asset: String,                        // Normalized upper-case asset symbol
  rawQuantity: String,                  // Raw quantity string from CSV
  quantity: Number,                     // Parsed float quantity (value kept for audits)
  priceUsd: Number,                     // Parsed float price (optional)
  fee: Number,                          // Parsed float fee (optional)
  note: String,                         // Original text notes
  isValid: Boolean,                     // Validation state flag
  validationErrors: [String],           // Ingestion error logs
  isDuplicate: Boolean                  // Set true if transactionId was repeated
}
```

#### Query Optimization Indexes:
- `{ runId: 1, source: 1, isValid: 1 }` (speeds up initial fetches of valid matching sets)
- `{ runId: 1, source: 1, asset: 1, type: 1 }` (facilitates asset and type clustering checks)

### 3. Reconciliation Results (`reconciliation_results`)

Tracks the final resolution state of pairings resolved by the matching engine.

```typescript
{
  _id: ObjectId,                        // Database identifier
  runId: ObjectId,                      // Reference to reconciliation_runs
  status: String,                       // "matched" | "conflicting" | "unmatched_user" | "unmatched_exchange"
  userTransactionId: ObjectId,          // Reference to transactions (optional)
  exchangeTransactionId: ObjectId,      // Reference to transactions (optional)
  reason: String                        // Reconciliation insight / audit note
}
```

#### Query Optimization Indexes:
- `{ runId: 1, status: 1 }` (filters tabs and lists unmatched records)

---

## Data Ingestion & Integrity Checks

To guarantee complete financial data safety, the ingestion parser processes CSV lines individually and checks them against structured constraints.

```
CSV Row Ingested
       │
       ├─► Check ID Present? ── No ──► Mark Invalid ("Missing ID")
       ├─► ID Cached Before? ── Yes ─► Mark Duplicate & Invalid
       ├─► Timestamp Parsable? ─ No ──► Mark Invalid ("Malformed timestamp")
       ├─► Quantity > 0? ────── No ──► Mark Invalid ("Quantity <= 0")
       └─► Type Supported? ──── No ──► Mark Invalid ("Invalid type")
```

All flags are saved with the transaction document in MongoDB. The matching engine ignores records marked with `isValid = false` or `isDuplicate = true`, but they are still exported in final reports under `unmatched_user` or `unmatched_exchange` with their validation log strings, ensuring that every record is fully accounted for.

# Transaction Reconciliation Engine

A Node.js backend application designed to ingest, validate, and reconcile cryptocurrency transaction records from two distinct sources: user-reported transaction logs and exchange exports. The engine processes messy datasets, flags validation failures without dropping rows, pairs transactions using configurable tolerances, and produces structured audit reports.

```
                  ┌──────────────────────┐
                  │   User Transactions  │ ──┐
                  └──────────────────────┘   │
                                             │
                                             ▼
┌─────────────────────────┐        ┌──────────────────┐        ┌───────────────────────┐
│ Configurable Tolerances │ ─────> │  Reconciliation  │ ─────> │ Reconciliation Report │
└─────────────────────────┘        │      Engine      │        │      (JSON / CSV)     │
                                   └──────────────────┘        └───────────────────────┘
                                             ▲
                  ┌──────────────────────┐   │
                  │ Exchange Transactions│ ──┘
                  └──────────────────────┘
```

## Features

- **Messy Data Handling** — captures malformed entries (incomplete timestamps, non-positive quantities) and isolates them in MongoDB with descriptive reasons.
- **Duplicate ID Mitigation** — automatically caches transaction IDs during ingestion to identify and isolate duplicate rows.
- **Multi-Pass Matching Engine** — pairs transactions by running perfect matching first, then wider-window conflict proximity matching.
- **Type Perspective Matching** — aligns corresponding opposite type perspectives (e.g. matching `TRANSFER_OUT` on user side with `TRANSFER_IN` on exchange).
- **Asset Alias Mapping** — normalizes asset symbols case-insensitively and maps common aliases (e.g., `bitcoin` / `BTC`, `ethereum` / `ether` / `ETH`).
- **REST Endpoints** — exposes endpoints to trigger runs, fetch summaries, list unmatched entries, and export side-by-side CSV audit files.
- **Interactive Web Interface** — dark-mode, single-page web dashboard to trigger runs, customize tolerances via sliders, and explore results dynamically.

## Usage

### 1. Start MongoDB Container

The engine requires MongoDB to store runs, ingested transactions, and reconciliation results.

```bash
docker-compose up -d
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Run the Development Server

```bash
# Starts Express server on port 3000
npm run dev
```

### 4. Trigger Reconciliation Run

To run a reconciliation on the preloaded sample CSV files:

```bash
curl -X POST http://localhost:3000/reconcile \
  -H "Content-Type: application/json" \
  -d '{"timestampTolerance": 300, "quantityTolerance": 0.01}'
```

To run with custom CSV file uploads:

```bash
curl -X POST http://localhost:3000/reconcile \
  -F "userFile=@user_transactions.csv" \
  -F "exchangeFile=@exchange_transactions.csv" \
  -F "timestampTolerance=300" \
  -F "quantityTolerance=0.01"
```

## Build & Test

### Run Test Suite

Runs 15 automated unit and integration tests covering data validations, normalizations, and API handlers.

```bash
npm run test
```

## Project Structure

```
recon-engine/
├── data/
│   ├── exchange_transactions.csv        # Preloaded exchange logs
│   └── user_transactions.csv            # Preloaded user logs
├── src/
│   ├── config/
│   │   └── index.js                    # Configuration parsing
│   ├── db/
│   │   ├── index.js                    # Database connection setup
│   │   └── models/
│   │       ├── ReconciliationResult.js # Pair results schema
│   │       ├── ReconciliationRun.js    # Ingest run tracker
│   │       └── Transaction.js          # Ingested transaction schema
│   ├── services/
│   │   ├── csvExporter.js              # Side-by-side CSV compiler
│   │   ├── ingestionService.js         # Parsing & validation layer
│   │   └── matchingService.js          # Multi-pass matching engine
│   ├── controllers/
│   │   └── reconciliationController.js # REST request handlers
│   ├── routes/
│   │   └── index.js                    # Router & upload configuration
│   ├── public/
│   │   ├── index.html                  # Interface document
│   │   ├── styles.css                  # Interface styling
│   │   └── app.js                      # Interface script
│   └── app.js                          # Express app bootstrap
├── tests/
│   ├── ingestion.test.js                # Validation unit tests
│   └── reconciliation.test.js          # Engine integration tests
├── docker-compose.yml                  # MongoDB container config
├── package.json                        # Scripts & libraries config
└── README.md                           # Documentation root
```

## Documentation

- **[Architecture & Database Design](docs/architecture.md)** — how the engine organizes data flows, stores records, and designs collections.
- **[Matching Engine Logic](docs/matching_engine.md)** — multi-pass matching strategy, normalization routines, and conflict detection bounds.
- **[API Specification](docs/api_specification.md)** — request and response schemas, parameters, and HTTP response codes.

## Requirements

- **Node.js 18.0.0+**
- **Docker & Docker Compose** (for database)
- **MongoDB 6.0** (or similar compatible version)

## License

MIT License. See [LICENSE](LICENSE) (if applicable).

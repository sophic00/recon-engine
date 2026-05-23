# API Specification

This document details the REST API specifications, parameters, payload schemas, and response formats for the reconciliation server.

## Endpoints Overview

| Method | Endpoint | Request Content-Type | Response Content-Type | Description |
| ------ | -------- | -------------------- | --------------------- | ----------- |
| `POST` | `/reconcile` | `multipart/form-data` or `application/json` | `application/json` | Triggers a reconciliation run. Ingests CSV files, runs the matching algorithm, and returns the execution summary. |
| `GET`  | `/report/:runId` | None | `application/json` or `text/csv` | Fetches the detailed pairings of the run. Returns a JSON report, or streams a CSV attachment if `?format=csv` is appended. |
| `GET`  | `/report/:runId/summary` | None | `application/json` | Returns status, execution parameters, and aggregate counts (matched, conflicting, unmatched) for the run. |
| `GET`  | `/report/:runId/unmatched` | None | `application/json` | Returns only unmatched or invalid transactions associated with the run, with detailed error reasoning. |
| `GET`  | `/runs` | None | `application/json` | Retrieves historical reconciliation runs sorted by creation date descending. |

---

## Endpoint Details

### 1. Trigger Reconciliation
Runs the ingestion pipeline and matching service.

- **Method**: `POST`
- **URL**: `/reconcile`
- **Payload Headers**:
  - `multipart/form-data` (when uploading custom files)
  - `application/json` (when running default sample files fallback)

#### Request Fields (Multipart):
- `userFile`: (File) User transactions CSV export.
- `exchangeFile`: (File) Exchange transactions CSV export.
- `timestampTolerance`: (Number, Optional) Allowed time differences in seconds. Default: `300`.
- `quantityTolerance`: (Number, Optional) Allowed percentage quantity delta. Default: `0.01`.

#### Request Body (JSON fallback):
```json
{
  "timestampTolerance": 300,
  "quantityTolerance": 0.01
}
```

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "message": "Reconciliation run completed successfully",
  "runId": "6a11690fb8d677a4e8b70a37",
  "config": {
    "timestampToleranceSeconds": 300,
    "quantityTolerancePct": 0.01,
    "proximityWindowSeconds": 3600
  },
  "summary": {
    "totalUserRows": 27,
    "totalExchangeRows": 25,
    "validUserRows": 23,
    "validExchangeRows": 25,
    "invalidUserRows": 4,
    "invalidExchangeRows": 0,
    "matchedCount": 22,
    "conflictingCount": 1,
    "unmatchedUserCount": 4,
    "unmatchedExchangeCount": 2
  }
}
```

---

### 2. Fetch Reconciliation Report
Fetches pairings for the given run ID.

- **Method**: `GET`
- **URL**: `/report/:runId`
- **Query Parameters**:
  - `format`: (String, Optional) Set to `csv` to download a CSV file. Otherwise, defaults to `json`.

#### Success Response (`200 OK` - JSON):
```json
{
  "run": {
    "_id": "6a11690fb8d677a4e8b70a37",
    "status": "completed",
    "createdAt": "2026-05-23T08:41:56.000Z",
    "config": {
      "timestampToleranceSeconds": 300,
      "quantityTolerancePct": 0.01,
      "proximityWindowSeconds": 3600
    },
    "summary": { ... }
  },
  "results": [
    {
      "_id": "6a11690fb8d677a4e8b70b5d",
      "runId": "6a11690fb8d677a4e8b70a37",
      "status": "matched",
      "userTransactionId": {
        "_id": "6a11690fb8d677a4e8b70a8d",
        "transactionId": "USR-001",
        "timestamp": "2024-03-01T09:00:00.000Z",
        "type": "BUY",
        "asset": "BTC",
        "quantity": 0.5,
        "priceUsd": 62000,
        "fee": 0.0005,
        "note": "Monthly DCA",
        "isValid": true
      },
      "exchangeTransactionId": {
        "_id": "6a11690fb8d677a4e8b70a92",
        "transactionId": "EXC-1001",
        "timestamp": "2024-03-01T09:00:32.000Z",
        "type": "BUY",
        "asset": "BTC",
        "quantity": 0.5,
        "priceUsd": 62000,
        "fee": 0.0005,
        "note": "",
        "isValid": true
      },
      "reason": "Matched successfully within configured tolerances"
    }
  ]
}
```

#### Success Response (`200 OK` - CSV):
Returns a downloadable file attachment `reconciliation_report_:runId.csv` with standard matching and side-by-side transaction columns.

---

### 3. Fetch Reconciliation Summary
Returns aggregate statistics of the run.

- **Method**: `GET`
- **URL**: `/report/:runId/summary`

#### Success Response (`200 OK`):
```json
{
  "runId": "6a11690fb8d677a4e8b70a37",
  "status": "completed",
  "createdAt": "2026-05-23T08:41:56.000Z",
  "completedAt": "2026-05-23T08:41:57.000Z",
  "config": {
    "timestampToleranceSeconds": 300,
    "quantityTolerancePct": 0.01,
    "proximityWindowSeconds": 3600
  },
  "summary": {
    "totalUserRows": 27,
    "totalExchangeRows": 25,
    "validUserRows": 23,
    "validExchangeRows": 25,
    "invalidUserRows": 4,
    "invalidExchangeRows": 0,
    "matchedCount": 22,
    "conflictingCount": 1,
    "unmatchedUserCount": 4,
    "unmatchedExchangeCount": 2
  }
}
```

---

### 4. Fetch Unmatched Transactions
Filters out matched or conflicting rows, returning only isolated data entries.

- **Method**: `GET`
- **URL**: `/report/:runId/unmatched`

#### Success Response (`200 OK`):
```json
{
  "runId": "6a11690fb8d677a4e8b70a37",
  "summary": {
    "unmatchedUserCount": 4,
    "unmatchedExchangeCount": 2
  },
  "results": [
    {
      "_id": "6a11690fb8d677a4e8b70baa",
      "runId": "6a11690fb8d677a4e8b70a37",
      "status": "unmatched_user",
      "userTransactionId": {
        "_id": "6a11690fb8d677a4e8b70a9d",
        "transactionId": "USR-018",
        "rawTimestamp": "2024-03-09T",
        "timestamp": null,
        "type": "SELL",
        "asset": "ETH",
        "quantity": 0.3,
        "isValid": false,
        "validationErrors": [
          "Malformed or incomplete timestamp format: \"2024-03-09T\""
        ]
      },
      "reason": "Ingestion Flagged: Malformed or incomplete timestamp format: \"2024-03-09T\""
    }
  ]
}
```

---

## Error Codes and Handling

Standard HTTP response status codes are returned when requests encounter issues:

| Status Code | Description | Payload Detail |
| ----------- | ----------- | -------------- |
| `400 Bad Request` | Request parameters are missing or invalid (e.g. negative timestamp tolerance). | `{"error": "Invalid timestampTolerance. Must be a positive integer."}` |
| `404 Not Found` | The requested reconciliation run ID could not be located in MongoDB. | `{"error": "Reconciliation run not found for ID: <runId>"}` |
| `500 Server Error` | The server encountered an unexpected runtime exception (e.g., database connection dropped). | `{"error": "Reconciliation run failed", "details": "<message>"}` |

import mongoose from 'mongoose';
import Transaction, { ITransaction } from '../db/models/Transaction';
import ReconciliationResult from '../db/models/ReconciliationResult';
import ReconciliationRun from '../db/models/ReconciliationRun';

export interface ReconcileOptions {
  timestampTolerance?: number;
  quantityTolerance?: number;
  proximityWindow?: number;
}

export interface MatchingSummary {
  totalUserRows: number;
  totalExchangeRows: number;
  validUserRows: number;
  validExchangeRows: number;
  invalidUserRows: number;
  invalidExchangeRows: number;
  matchedCount: number;
  conflictingCount: number;
  unmatchedUserCount: number;
  unmatchedExchangeCount: number;
}

/**
 * Normalizes crypto asset names/symbols.
 * e.g., 'bitcoin' -> 'BTC', 'ether' -> 'ETH'
 */
export const normalizeAsset = (asset: string): string => {
  if (!asset) return '';
  const upper = asset.trim().toUpperCase();
  const aliases: Record<string, string> = {
    'BITCOIN': 'BTC',
    'ETHER': 'ETH',
    'ETHEREUM': 'ETH',
    'TETHER': 'USDT',
    'SOLANA': 'SOL',
    'POLYGON': 'MATIC',
    'CHAINLINK': 'LINK'
  };
  return aliases[upper] || upper;
};

/**
 * Matches types, supporting opposite perspectives for transfers.
 * e.g., TRANSFER_OUT on User matches TRANSFER_IN on Exchange.
 */
export const isTypeMatch = (type1: string, type2: string): boolean => {
  if (type1 === type2) return true;
  if (type1 === 'TRANSFER_OUT' && type2 === 'TRANSFER_IN') return true;
  if (type1 === 'TRANSFER_IN' && type2 === 'TRANSFER_OUT') return true;
  return false;
};

/**
 * Reconciles user and exchange transactions for a given run.
 */
export const reconcileRun = async (
  runId: mongoose.Types.ObjectId,
  options: ReconcileOptions = {}
): Promise<MatchingSummary> => {
  const run = await ReconciliationRun.findById(runId);
  if (!run) {
    throw new Error(`Reconciliation run not found: ${runId}`);
  }

  const timestampTolerance = options.timestampTolerance ?? run.config.timestampToleranceSeconds;
  const quantityTolerance = options.quantityTolerance ?? run.config.quantityTolerancePct;
  const proximityWindow = options.proximityWindow ?? run.config.proximityWindowSeconds;

  // 1. Fetch valid, non-duplicate transactions
  const userTxes = await Transaction.find({ runId, source: 'user', isValid: true, isDuplicate: false });
  const exchangeTxes = await Transaction.find({ runId, source: 'exchange', isValid: true, isDuplicate: false });

  // 2. Fetch invalid/duplicate transactions to list them as unmatched with error reasoning
  const invalidUserTxes = await Transaction.find({ runId, source: 'user', $or: [{ isValid: false }, { isDuplicate: true }] });
  const invalidExchangeTxes = await Transaction.find({ runId, source: 'exchange', $or: [{ isValid: false }, { isDuplicate: true }] });

  const matchedUserIds = new Set<string>();
  const matchedExchangeIds = new Set<string>();
  const resultsToInsert: any[] = [];

  // Helper to calculate percentage difference
  const getQuantityDiffPct = (q1: number, q2: number): number => {
    if (q1 === 0) return q2 === 0 ? 0 : 100;
    return (Math.abs(q1 - q2) / q1) * 100;
  };

  // ==========================================
  // PASS 1: Perfect Match Detection
  // ==========================================
  for (const u of userTxes) {
    const uAsset = normalizeAsset(u.asset);
    
    // Find all matching exchange candidates within tolerances
    const candidates: Array<{ e: ITransaction; timeDiffSec: number; qtyDiffPct: number }> = [];
    for (const e of exchangeTxes) {
      if (matchedExchangeIds.has(e._id.toString())) continue;

      const eAsset = normalizeAsset(e.asset);
      if (uAsset !== eAsset) continue;
      if (!isTypeMatch(u.type, e.type)) continue;

      const uTime = u.timestamp ? u.timestamp.getTime() : 0;
      const eTime = e.timestamp ? e.timestamp.getTime() : 0;
      const timeDiffSec = Math.abs(uTime - eTime) / 1000;
      if (timeDiffSec > timestampTolerance) continue;

      const qtyDiffPct = getQuantityDiffPct(u.quantity || 0, e.quantity || 0);
      if (qtyDiffPct > quantityTolerance) continue;

      candidates.push({ e, timeDiffSec, qtyDiffPct });
    }

    if (candidates.length > 0) {
      // Sort candidates by timestamp difference first, then quantity difference
      candidates.sort((a, b) => a.timeDiffSec - b.timeDiffSec || a.qtyDiffPct - b.qtyDiffPct);
      const best = candidates[0].e;

      matchedUserIds.add(u._id.toString());
      matchedExchangeIds.add(best._id.toString());

      resultsToInsert.push({
        runId,
        status: 'matched',
        userTransactionId: u._id,
        exchangeTransactionId: best._id,
        reason: 'Matched successfully within configured tolerances'
      });
    }
  }

  // ==========================================
  // PASS 2: Conflict & Proximity Detection
  // ==========================================
  for (const u of userTxes) {
    if (matchedUserIds.has(u._id.toString())) continue;
    const uAsset = normalizeAsset(u.asset);

    // Find exchange transactions in broader proximity
    const candidates: Array<{ e: ITransaction; timeDiffSec: number }> = [];
    for (const e of exchangeTxes) {
      if (matchedExchangeIds.has(e._id.toString())) continue;

      const eAsset = normalizeAsset(e.asset);
      if (uAsset !== eAsset) continue;
      if (!isTypeMatch(u.type, e.type)) continue;

      const uTime = u.timestamp ? u.timestamp.getTime() : 0;
      const eTime = e.timestamp ? e.timestamp.getTime() : 0;
      const timeDiffSec = Math.abs(uTime - eTime) / 1000;
      if (timeDiffSec > proximityWindow) continue;

      candidates.push({ e, timeDiffSec });
    }

    if (candidates.length > 0) {
      // Sort by proximity in time
      candidates.sort((a, b) => a.timeDiffSec - b.timeDiffSec);
      const best = candidates[0].e;

      matchedUserIds.add(u._id.toString());
      matchedExchangeIds.add(best._id.toString());

      const uTime = u.timestamp ? u.timestamp.getTime() : 0;
      const eTime = best.timestamp ? best.timestamp.getTime() : 0;
      const timeDiffSec = Math.abs(uTime - eTime) / 1000;
      const qtyDiffPct = getQuantityDiffPct(u.quantity || 0, best.quantity || 0);
      
      const reasons: string[] = [];
      if (timeDiffSec > timestampTolerance) {
        reasons.push(`Timestamp diff is ${timeDiffSec}s (limit is ${timestampTolerance}s)`);
      }
      if (qtyDiffPct > quantityTolerance) {
        reasons.push(`Quantity diff is ${qtyDiffPct.toFixed(4)}% (limit is ${quantityTolerance}%)`);
      }
      
      resultsToInsert.push({
        runId,
        status: 'conflicting',
        userTransactionId: u._id,
        exchangeTransactionId: best._id,
        reason: `Conflict: ${reasons.join(', ')}`
      });
    }
  }

  // ==========================================
  // PASS 3: Unmatched User Transactions
  // ==========================================
  for (const u of userTxes) {
    if (matchedUserIds.has(u._id.toString())) continue;
    resultsToInsert.push({
      runId,
      status: 'unmatched_user',
      userTransactionId: u._id,
      reason: 'No matching transaction found on exchange side within proximity window'
    });
  }

  // Handle invalid/duplicate user transactions
  for (const u of invalidUserTxes) {
    resultsToInsert.push({
      runId,
      status: 'unmatched_user',
      userTransactionId: u._id,
      reason: `Ingestion Flagged: ${u.validationErrors.join('; ')}`
    });
  }

  // ==========================================
  // PASS 4: Unmatched Exchange Transactions
  // ==========================================
  for (const e of exchangeTxes) {
    if (matchedExchangeIds.has(e._id.toString())) continue;
    resultsToInsert.push({
      runId,
      status: 'unmatched_exchange',
      exchangeTransactionId: e._id,
      reason: 'No matching transaction found on user side within proximity window'
    });
  }

  // Handle invalid/duplicate exchange transactions
  for (const e of invalidExchangeTxes) {
    resultsToInsert.push({
      runId,
      status: 'unmatched_exchange',
      exchangeTransactionId: e._id,
      reason: `Ingestion Flagged: ${e.validationErrors.join('; ')}`
    });
  }

  // Save all reconciliation results
  if (resultsToInsert.length > 0) {
    await ReconciliationResult.insertMany(resultsToInsert);
  }

  // ==========================================
  // Calculate and update run summary
  // ==========================================
  const summary: MatchingSummary = {
    totalUserRows: userTxes.length + invalidUserTxes.length,
    totalExchangeRows: exchangeTxes.length + invalidExchangeTxes.length,
    validUserRows: userTxes.length,
    validExchangeRows: exchangeTxes.length,
    invalidUserRows: invalidUserTxes.length,
    invalidExchangeRows: invalidExchangeTxes.length,
    matchedCount: resultsToInsert.filter(r => r.status === 'matched').length,
    conflictingCount: resultsToInsert.filter(r => r.status === 'conflicting').length,
    unmatchedUserCount: resultsToInsert.filter(r => r.status === 'unmatched_user').length,
    unmatchedExchangeCount: resultsToInsert.filter(r => r.status === 'unmatched_exchange').length
  };

  run.status = 'completed';
  run.completedAt = new Date();
  run.summary = summary;
  await run.save();

  return summary;
};

import { stringify } from 'csv-stringify';
import mongoose from 'mongoose';
import ReconciliationResult from '../db/models/ReconciliationResult';
import { ITransaction } from '../db/models/Transaction';

export interface CSVRow {
  reconciliation_status: string;
  reconciliation_reason: string;
  user_transaction_id: string;
  user_timestamp: string;
  user_type: string;
  user_asset: string;
  user_quantity: string;
  user_price_usd: string;
  user_fee: string;
  exchange_transaction_id: string;
  exchange_timestamp: string;
  exchange_type: string;
  exchange_asset: string;
  exchange_quantity: string;
  exchange_price_usd: string;
  exchange_fee: string;
}

/**
 * Formats a single database result into a flat object suited for CSV headers.
 */
export const formatResultRow = (result: any): CSVRow => {
  const u = result.userTransactionId as ITransaction | undefined;
  const e = result.exchangeTransactionId as ITransaction | undefined;

  const statusLabelMap: Record<string, string> = {
    'matched': 'Matched',
    'conflicting': 'Conflicting',
    'unmatched_user': 'Unmatched (User only)',
    'unmatched_exchange': 'Unmatched (Exchange only)'
  };

  return {
    reconciliation_status: statusLabelMap[result.status] || result.status,
    reconciliation_reason: result.reason,
    
    // User fields
    user_transaction_id: u ? u.transactionId : '',
    user_timestamp: u ? (u.rawTimestamp || (u.timestamp ? u.timestamp.toISOString() : '')) : '',
    user_type: u ? (u.rawType || u.type) : '',
    user_asset: u ? (u.rawAsset || u.asset) : '',
    user_quantity: u ? (u.rawQuantity || (u.quantity !== null ? u.quantity!.toString() : '')) : '',
    user_price_usd: u && u.priceUsd !== null ? u.priceUsd.toString() : '',
    user_fee: u && u.fee !== null ? u.fee.toString() : '',

    // Exchange fields
    exchange_transaction_id: e ? e.transactionId : '',
    exchange_timestamp: e ? (e.rawTimestamp || (e.timestamp ? e.timestamp.toISOString() : '')) : '',
    exchange_type: e ? (e.rawType || e.type) : '',
    exchange_asset: e ? (e.rawAsset || e.asset) : '',
    exchange_quantity: e ? (e.rawQuantity || (e.quantity !== null ? e.quantity!.toString() : '')) : '',
    exchange_price_usd: e && e.priceUsd !== null ? e.priceUsd.toString() : '',
    exchange_fee: e && e.fee !== null ? e.fee.toString() : ''
  };
};

/**
 * Generates a full CSV report string for the given runId.
 */
export const exportReportToCSV = async (runId: mongoose.Types.ObjectId): Promise<string> => {
  const results = await ReconciliationResult.find({ runId })
    .populate('userTransactionId')
    .populate('exchangeTransactionId');

  const rows = results.map(formatResultRow);

  return new Promise((resolve, reject) => {
    stringify(rows, {
      header: true,
      columns: [
        { key: 'reconciliation_status', header: 'Reconciliation Status' },
        { key: 'reconciliation_reason', header: 'Reconciliation Reason' },
        { key: 'user_transaction_id', header: 'User Transaction ID' },
        { key: 'user_timestamp', header: 'User Timestamp' },
        { key: 'user_type', header: 'User Type' },
        { key: 'user_asset', header: 'User Asset' },
        { key: 'user_quantity', header: 'User Quantity' },
        { key: 'user_price_usd', header: 'User Price USD' },
        { key: 'user_fee', header: 'User Fee' },
        { key: 'exchange_transaction_id', header: 'Exchange Transaction ID' },
        { key: 'exchange_timestamp', header: 'Exchange Timestamp' },
        { key: 'exchange_type', header: 'Exchange Type' },
        { key: 'exchange_asset', header: 'Exchange Asset' },
        { key: 'exchange_quantity', header: 'Exchange Quantity' },
        { key: 'exchange_price_usd', header: 'Exchange Price USD' },
        { key: 'exchange_fee', header: 'Exchange Fee' }
      ]
    }, (err, output) => {
      if (err) {
        reject(new Error(`Failed to generate CSV: ${err.message}`));
      } else {
        resolve(output!);
      }
    });
  });
};

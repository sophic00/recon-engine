import { parse } from 'csv-parse';
import mongoose from 'mongoose';
import Transaction, { ITransaction } from '../db/models/Transaction';

export interface ValidationResult {
  isValid: boolean;
  isDuplicate: boolean;
  validationErrors: string[];
  normalized: {
    transactionId: string;
    rawTimestamp: string;
    timestamp: Date | null;
    rawType: string;
    type: 'BUY' | 'SELL' | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'UNKNOWN';
    rawAsset: string;
    asset: string;
    rawQuantity: string;
    quantity: number | null;
    priceUsd: number | null;
    fee: number | null;
    note: string;
  };
}

export interface IngestionResult {
  totalRows: number;
  validCount: number;
  invalidCount: number;
}

/**
 * Parses CSV buffer or string into raw records.
 */
export const parseCSV = (content: string | Buffer): Promise<any[]> => {
  return new Promise((resolve, reject) => {
    parse(content, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true
    }, (err, records) => {
      if (err) {
        reject(new Error(`Failed to parse CSV: ${err.message}`));
      } else {
        resolve(records);
      }
    });
  });
};

/**
 * Validates and normalizes a raw transaction record.
 */
export const validateAndNormalize = (record: Record<string, string>, encounteredIds: Set<string>): ValidationResult => {
  const errors: string[] = [];
  let isValid = true;
  
  // 1. Transaction ID Validation
  const transactionId = record.transaction_id ? record.transaction_id.trim() : '';
  if (!transactionId) {
    errors.push('Transaction ID is missing or empty');
    isValid = false;
  }

  // 2. Duplicate Detection
  let isDuplicate = false;
  if (transactionId) {
    if (encounteredIds.has(transactionId)) {
      errors.push(`Duplicate transaction ID: ${transactionId} already exists in source file`);
      isValid = false;
      isDuplicate = true;
    } else {
      encounteredIds.add(transactionId);
    }
  }

  // 3. Timestamp Validation & Parsing
  let parsedTimestamp: Date | null = null;
  const rawTimestamp = record.timestamp ? record.timestamp.trim() : '';
  if (!rawTimestamp) {
    errors.push('Timestamp is missing or empty');
    isValid = false;
  } else {
    if (rawTimestamp.endsWith('T') || rawTimestamp.endsWith('-')) {
      errors.push(`Malformed or incomplete timestamp format: "${rawTimestamp}"`);
      isValid = false;
    } else {
      const date = new Date(rawTimestamp);
      if (isNaN(date.getTime())) {
        errors.push(`Malformed timestamp: "${rawTimestamp}" could not be parsed`);
        isValid = false;
      } else {
        parsedTimestamp = date;
      }
    }
  }

  // 4. Type Validation & Normalization
  let normalizedType: 'BUY' | 'SELL' | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'UNKNOWN' = 'UNKNOWN';
  const rawType = record.type ? record.type.trim().toUpperCase() : '';
  const validTypes = ['BUY', 'SELL', 'TRANSFER_OUT', 'TRANSFER_IN'];
  if (!rawType) {
    errors.push('Transaction type is missing or empty');
    isValid = false;
  } else if (!validTypes.includes(rawType)) {
    errors.push(`Invalid transaction type: "${rawType}". Must be BUY, SELL, TRANSFER_OUT, or TRANSFER_IN`);
    isValid = false;
    normalizedType = 'UNKNOWN';
  } else {
    normalizedType = rawType as 'BUY' | 'SELL' | 'TRANSFER_OUT' | 'TRANSFER_IN';
  }

  // 5. Asset Validation & Normalization
  const rawAsset = record.asset ? record.asset.trim() : '';
  let normalizedAsset = '';
  if (!rawAsset) {
    errors.push('Asset name/symbol is missing or empty');
    isValid = false;
  } else {
    normalizedAsset = rawAsset.toUpperCase();
  }

  // 6. Quantity Validation
  let parsedQuantity: number | null = null;
  const rawQuantity = record.quantity ? record.quantity.trim() : '';
  if (!rawQuantity) {
    errors.push('Quantity is missing or empty');
    isValid = false;
  } else {
    const qty = parseFloat(rawQuantity);
    if (isNaN(qty)) {
      errors.push(`Invalid quantity: "${rawQuantity}" is not a number`);
      isValid = false;
    } else if (qty <= 0) {
      errors.push(`Invalid quantity: ${qty} must be greater than zero`);
      isValid = false;
      parsedQuantity = qty; // Keep value for debugging, but flag invalid
    } else {
      parsedQuantity = qty;
    }
  }

  // 7. Optional numeric fields (Price & Fee)
  const priceUsd = record.price_usd && record.price_usd.trim() !== '' ? parseFloat(record.price_usd) : null;
  const fee = record.fee && record.fee.trim() !== '' ? parseFloat(record.fee) : null;

  return {
    isValid,
    isDuplicate,
    validationErrors: errors,
    normalized: {
      transactionId: transactionId || 'UNKNOWN_ID',
      rawTimestamp,
      timestamp: parsedTimestamp,
      rawType: record.type || '',
      type: normalizedType,
      rawAsset,
      asset: normalizedAsset,
      rawQuantity,
      quantity: parsedQuantity,
      priceUsd: priceUsd !== null && isNaN(priceUsd) ? null : priceUsd,
      fee: fee !== null && isNaN(fee) ? null : fee,
      note: record.note ? record.note.trim() : ''
    }
  };
};

/**
 * Ingests a CSV input, validates and saves all records to the database.
 */
export const ingestSource = async (
  runId: mongoose.Types.ObjectId,
  source: 'user' | 'exchange',
  csvContent: string
): Promise<IngestionResult> => {
  const rawRecords = await parseCSV(csvContent);
  const encounteredIds = new Set<string>();
  
  let validCount = 0;
  let invalidCount = 0;
  
  const transactionsToInsert: any[] = [];

  for (const rawRecord of rawRecords) {
    const { isValid, isDuplicate, validationErrors, normalized } = validateAndNormalize(rawRecord, encounteredIds);
    
    if (isValid) {
      validCount++;
    } else {
      invalidCount++;
    }

    transactionsToInsert.push({
      runId,
      source,
      ...normalized,
      isValid,
      validationErrors,
      isDuplicate
    });
  }

  // Save all transactions (both valid and invalid) in bulk
  if (transactionsToInsert.length > 0) {
    await Transaction.insertMany(transactionsToInsert);
  }

  return {
    totalRows: rawRecords.length,
    validCount,
    invalidCount
  };
};

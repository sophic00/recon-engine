import mongoose, { Document, Schema } from 'mongoose';

export interface ITransaction extends Document {
  runId: mongoose.Types.ObjectId;
  source: 'user' | 'exchange';
  transactionId: string;
  rawTimestamp?: string;
  timestamp?: Date | null;
  rawType?: string;
  type: 'BUY' | 'SELL' | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'UNKNOWN';
  rawAsset?: string;
  asset: string;
  rawQuantity?: string;
  quantity: number | null;
  priceUsd: number | null;
  fee: number | null;
  note?: string;
  isValid: boolean;
  validationErrors: string[];
  isDuplicate: boolean;
}

const TransactionSchema: Schema = new Schema({
  runId: {
    type: Schema.Types.ObjectId,
    ref: 'ReconciliationRun',
    required: true,
    index: true
  },
  source: {
    type: String,
    enum: ['user', 'exchange'],
    required: true,
    index: true
  },
  transactionId: {
    type: String,
    required: true
  },
  rawTimestamp: {
    type: String
  },
  timestamp: {
    type: Date
  },
  rawType: {
    type: String
  },
  type: {
    type: String,
    enum: ['BUY', 'SELL', 'TRANSFER_OUT', 'TRANSFER_IN', 'UNKNOWN']
  },
  rawAsset: {
    type: String
  },
  asset: {
    type: String
  },
  rawQuantity: {
    type: String
  },
  quantity: {
    type: Number
  },
  priceUsd: {
    type: Number
  },
  fee: {
    type: Number
  },
  note: {
    type: String
  },
  isValid: {
    type: Boolean,
    default: true,
    index: true
  },
  validationErrors: {
    type: [String],
    default: []
  },
  isDuplicate: {
    type: Boolean,
    default: false
  }
});

// Set compound indexes to speed up matching logic
TransactionSchema.index({ runId: 1, source: 1, isValid: 1 });
TransactionSchema.index({ runId: 1, source: 1, asset: 1, type: 1 });

export default mongoose.model<ITransaction>('Transaction', TransactionSchema);

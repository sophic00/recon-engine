import mongoose, { Document, Schema } from 'mongoose';

export interface IReconciliationRun extends Document {
  status: 'processing' | 'completed' | 'failed';
  createdAt: Date;
  completedAt?: Date;
  config: {
    timestampToleranceSeconds: number;
    quantityTolerancePct: number;
    proximityWindowSeconds: number;
  };
  summary: {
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
  };
  errorDetail?: string;
}

const ReconciliationRunSchema: Schema = new Schema({
  status: {
    type: String,
    enum: ['processing', 'completed', 'failed'],
    default: 'processing'
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  completedAt: {
    type: Date
  },
  config: {
    timestampToleranceSeconds: {
      type: Number,
      required: true
    },
    quantityTolerancePct: {
      type: Number,
      required: true
    },
    proximityWindowSeconds: {
      type: Number,
      required: true
    }
  },
  summary: {
    totalUserRows: { type: Number, default: 0 },
    totalExchangeRows: { type: Number, default: 0 },
    validUserRows: { type: Number, default: 0 },
    validExchangeRows: { type: Number, default: 0 },
    invalidUserRows: { type: Number, default: 0 },
    invalidExchangeRows: { type: Number, default: 0 },
    matchedCount: { type: Number, default: 0 },
    conflictingCount: { type: Number, default: 0 },
    unmatchedUserCount: { type: Number, default: 0 },
    unmatchedExchangeCount: { type: Number, default: 0 }
  },
  errorDetail: {
    type: String
  }
});

export default mongoose.model<IReconciliationRun>('ReconciliationRun', ReconciliationRunSchema);

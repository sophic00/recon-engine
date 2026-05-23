import mongoose, { Document, Schema } from 'mongoose';

export interface IReconciliationResult extends Document {
  runId: mongoose.Types.ObjectId;
  status: 'matched' | 'conflicting' | 'unmatched_user' | 'unmatched_exchange';
  userTransactionId?: mongoose.Types.ObjectId;
  exchangeTransactionId?: mongoose.Types.ObjectId;
  reason: string;
}

const ReconciliationResultSchema: Schema = new Schema({
  runId: {
    type: Schema.Types.ObjectId,
    ref: 'ReconciliationRun',
    required: true,
    index: true
  },
  status: {
    type: String,
    enum: ['matched', 'conflicting', 'unmatched_user', 'unmatched_exchange'],
    required: true,
    index: true
  },
  userTransactionId: {
    type: Schema.Types.ObjectId,
    ref: 'Transaction'
  },
  exchangeTransactionId: {
    type: Schema.Types.ObjectId,
    ref: 'Transaction'
  },
  reason: {
    type: String,
    required: true
  }
});

ReconciliationResultSchema.index({ runId: 1, status: 1 });

export default mongoose.model<IReconciliationResult>('ReconciliationResult', ReconciliationResultSchema);

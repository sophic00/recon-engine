import { Request, Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import mongoose from 'mongoose';
import ReconciliationRun from '../db/models/ReconciliationRun';
import ReconciliationResult from '../db/models/ReconciliationResult';
import config from '../config';
import { ingestSource } from '../services/ingestionService';
import { reconcileRun } from '../services/matchingService';
import { exportReportToCSV } from '../services/csvExporter';

// Extend Request type to support Multer files
interface MulterRequest extends Request {
  files?: {
    userFile?: Express.Multer.File[];
    exchangeFile?: Express.Multer.File[];
  } | any;
}

/**
 * Trigger reconciliation run
 * POST /reconcile
 */
export const triggerReconciliation = async (req: MulterRequest, res: Response): Promise<any> => {
  let run: any = null;
  try {
    // 1. Extract and validate tolerance parameters
    const timestampTolerance = req.body.timestampTolerance ? parseInt(req.body.timestampTolerance, 10) : config.defaultTimestampTolerance;
    const quantityTolerance = req.body.quantityTolerance ? parseFloat(req.body.quantityTolerance) : config.defaultQuantityTolerance;
    const proximityWindow = req.body.proximityWindow ? parseInt(req.body.proximityWindow, 10) : config.defaultProximityWindow;

    if (isNaN(timestampTolerance) || timestampTolerance <= 0) {
      return res.status(400).json({ error: 'Invalid timestampTolerance. Must be a positive integer.' });
    }
    if (isNaN(quantityTolerance) || quantityTolerance < 0) {
      return res.status(400).json({ error: 'Invalid quantityTolerance. Must be a non-negative number.' });
    }

    // 2. Create historical run record in database
    run = await ReconciliationRun.create({
      status: 'processing',
      config: {
        timestampToleranceSeconds: timestampTolerance,
        quantityTolerancePct: quantityTolerance,
        proximityWindowSeconds: proximityWindow
      }
    });

    // 3. Load CSV contents (either uploaded files or default sample files in data/)
    let userCsvContent = '';
    let exchangeCsvContent = '';

    if (req.files && req.files.userFile && req.files.exchangeFile) {
      // Use uploaded files
      userCsvContent = req.files.userFile[0].buffer.toString('utf-8');
      exchangeCsvContent = req.files.exchangeFile[0].buffer.toString('utf-8');
    } else {
      // Fall back to default sample files
      const defaultUserPath = path.join(__dirname, '../../data/user_transactions.csv');
      const defaultExchangePath = path.join(__dirname, '../../data/exchange_transactions.csv');

      try {
        userCsvContent = await fs.readFile(defaultUserPath, 'utf-8');
        exchangeCsvContent = await fs.readFile(defaultExchangePath, 'utf-8');
      } catch (err: any) {
        throw new Error(`Default transaction files not found. Please upload custom CSV files. Details: ${err.message}`);
      }
    }

    // 4. Ingest and validate user source
    const userIngest = await ingestSource(run._id as mongoose.Types.ObjectId, 'user', userCsvContent);

    // 5. Ingest and validate exchange source
    const exchangeIngest = await ingestSource(run._id as mongoose.Types.ObjectId, 'exchange', exchangeCsvContent);

    // 6. Run the matching algorithm
    const summary = await reconcileRun(run._id as mongoose.Types.ObjectId, {
      timestampTolerance,
      quantityTolerance,
      proximityWindow
    });

    // 7. Update run summary counters in MongoDB
    run.summary = {
      totalUserRows: userIngest.totalRows,
      totalExchangeRows: exchangeIngest.totalRows,
      validUserRows: userIngest.validCount,
      validExchangeRows: exchangeIngest.validCount,
      invalidUserRows: userIngest.invalidCount,
      invalidExchangeRows: exchangeIngest.invalidCount,
      matchedCount: summary.matchedCount,
      conflictingCount: summary.conflictingCount,
      unmatchedUserCount: summary.unmatchedUserCount,
      unmatchedExchangeCount: summary.unmatchedExchangeCount
    };
    run.status = 'completed';
    run.completedAt = new Date();
    await run.save();

    return res.status(200).json({
      success: true,
      message: 'Reconciliation run completed successfully',
      runId: run._id,
      config: run.config,
      summary: run.summary
    });

  } catch (error: any) {
    console.error('Reconciliation execution error:', error);
    if (run) {
      run.status = 'failed';
      run.errorDetail = error.message;
      run.completedAt = new Date();
      await run.save();
    }
    return res.status(500).json({
      error: 'Reconciliation run failed',
      details: error.message
    });
  }
};

/**
 * Fetch reconciliation report for a run (JSON or CSV download)
 * GET /report/:runId
 */
export const getReport = async (req: Request, res: Response): Promise<any> => {
  const runId = req.params.runId as string;
  const { format } = req.query;

  try {
    if (!mongoose.Types.ObjectId.isValid(runId)) {
      return res.status(400).json({ error: 'Invalid runId format.' });
    }

    const runObjectId = new mongoose.Types.ObjectId(runId);
    const run = await ReconciliationRun.findById(runObjectId);
    if (!run) {
      return res.status(404).json({ error: `Reconciliation run not found for ID: ${runId}` });
    }

    if (format === 'csv') {
      const csvString = await exportReportToCSV(runObjectId);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=reconciliation_report_${runId}.csv`);
      return res.status(200).send(csvString);
    }

    // Default JSON response
    const results = await ReconciliationResult.find({ runId: runObjectId })
      .populate('userTransactionId')
      .populate('exchangeTransactionId');

    return res.status(200).json({
      run,
      results
    });

  } catch (error: any) {
    console.error('Error fetching report:', error);
    return res.status(500).json({ error: 'Failed to fetch report', details: error.message });
  }
};

/**
 * Fetch counts: matched, conflicting, unmatched
 * GET /report/:runId/summary
 */
export const getReportSummary = async (req: Request, res: Response): Promise<any> => {
  const runId = req.params.runId as string;

  try {
    if (!mongoose.Types.ObjectId.isValid(runId)) {
      return res.status(400).json({ error: 'Invalid runId format.' });
    }

    const run = await ReconciliationRun.findById(new mongoose.Types.ObjectId(runId));
    if (!run) {
      return res.status(404).json({ error: `Reconciliation run not found for ID: ${runId}` });
    }

    return res.status(200).json({
      runId: run._id,
      status: run.status,
      createdAt: run.createdAt,
      completedAt: run.completedAt,
      config: run.config,
      summary: run.summary
    });

  } catch (error: any) {
    console.error('Error fetching summary:', error);
    return res.status(500).json({ error: 'Failed to fetch report summary', details: error.message });
  }
};

/**
 * Fetch only unmatched rows with reasons
 * GET /report/:runId/unmatched
 */
export const getUnmatchedReport = async (req: Request, res: Response): Promise<any> => {
  const runId = req.params.runId as string;

  try {
    if (!mongoose.Types.ObjectId.isValid(runId)) {
      return res.status(400).json({ error: 'Invalid runId format.' });
    }

    const runObjectId = new mongoose.Types.ObjectId(runId);
    const run = await ReconciliationRun.findById(runObjectId);
    if (!run) {
      return res.status(404).json({ error: `Reconciliation run not found for ID: ${runId}` });
    }

    const unmatchedResults = await ReconciliationResult.find({
      runId: runObjectId,
      status: { $in: ['unmatched_user', 'unmatched_exchange'] }
    })
    .populate('userTransactionId')
    .populate('exchangeTransactionId');

    return res.status(200).json({
      runId: run._id,
      summary: {
        unmatchedUserCount: run.summary.unmatchedUserCount,
        unmatchedExchangeCount: run.summary.unmatchedExchangeCount
      },
      results: unmatchedResults
    });

  } catch (error: any) {
    console.error('Error fetching unmatched report:', error);
    return res.status(500).json({ error: 'Failed to fetch unmatched report', details: error.message });
  }
};

/**
 * Get all historical runs
 * GET /api/runs
 */
export const getHistoricalRuns = async (req: Request, res: Response): Promise<any> => {
  try {
    const runs = await ReconciliationRun.find().sort({ createdAt: -1 });
    return res.status(200).json(runs);
  } catch (error: any) {
    console.error('Error fetching historical runs:', error);
    return res.status(500).json({ error: 'Failed to fetch historical runs', details: error.message });
  }
};

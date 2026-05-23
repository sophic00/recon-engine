import { Router } from 'express';
import multer from 'multer';
import * as controller from '../controllers/reconciliationController';

const router = Router();

// Configure multer to parse incoming multipart form-data (store in memory buffer)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB file limit
  }
});

// Configure upload middleware for two files
const uploadMiddleware = upload.fields([
  { name: 'userFile', maxCount: 1 },
  { name: 'exchangeFile', maxCount: 1 }
]);

// REST API Endpoints matching user specification
router.post('/reconcile', uploadMiddleware, controller.triggerReconciliation);
router.get('/report/:runId', controller.getReport);
router.get('/report/:runId/summary', controller.getReportSummary);
router.get('/report/:runId/unmatched', controller.getUnmatchedReport);

// Additional audit endpoints for the historical list
router.get('/runs', controller.getHistoricalRuns);

export default router;

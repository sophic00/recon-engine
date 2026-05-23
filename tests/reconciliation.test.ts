import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app';
import config from '../src/config';
import ReconciliationRun from '../src/db/models/ReconciliationRun';
import Transaction from '../src/db/models/Transaction';
import ReconciliationResult from '../src/db/models/ReconciliationResult';
import { normalizeAsset, isTypeMatch } from '../src/services/matchingService';

describe('Reconciliation Engine Integration & API Tests', () => {
  
  beforeAll(async () => {
    // Connect to test database
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(config.mongodbUri);
    }
  });

  afterAll(async () => {
    // Close database connection
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    // Clear collections before each test to ensure test isolation
    await ReconciliationRun.deleteMany({});
    await Transaction.deleteMany({});
    await ReconciliationResult.deleteMany({});
  });

  describe('Service Helper Functions Unit Tests', () => {
    test('normalizeAsset() should map common aliases to normalized symbols', () => {
      expect(normalizeAsset('bitcoin')).toBe('BTC');
      expect(normalizeAsset('BTC')).toBe('BTC');
      expect(normalizeAsset('ethereum')).toBe('ETH');
      expect(normalizeAsset('ether')).toBe('ETH');
      expect(normalizeAsset('ETH')).toBe('ETH');
      expect(normalizeAsset('solana')).toBe('SOL');
      expect(normalizeAsset('SOL')).toBe('SOL');
      expect(normalizeAsset('USDT')).toBe('USDT');
      expect(normalizeAsset('tether')).toBe('USDT');
      expect(normalizeAsset('LINK')).toBe('LINK');
      expect(normalizeAsset('chainlink')).toBe('LINK');
    });

    test('isTypeMatch() should handle standard types and inverse perspective mappings', () => {
      expect(isTypeMatch('BUY', 'BUY')).toBe(true);
      expect(isTypeMatch('SELL', 'SELL')).toBe(true);
      expect(isTypeMatch('TRANSFER_OUT', 'TRANSFER_IN')).toBe(true);
      expect(isTypeMatch('TRANSFER_IN', 'TRANSFER_OUT')).toBe(true);
      expect(isTypeMatch('BUY', 'SELL')).toBe(false);
      expect(isTypeMatch('TRANSFER_OUT', 'TRANSFER_OUT')).toBe(true);
    });
  });

  describe('REST API Endpoints Integration Tests', () => {
    
    test('POST /reconcile should run reconciliation with default preloaded sample files', async () => {
      const response = await request(app)
        .post('/reconcile')
        .send({
          timestampTolerance: 300,
          quantityTolerance: 0.05
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.runId).toBeDefined();
      expect(response.body.summary).toBeDefined();

      const runId = response.body.runId;

      const run = await ReconciliationRun.findById(runId);
      expect(run).toBeDefined();
      expect(run!.status).toBe('completed');
      expect(run!.summary.matchedCount).toBeGreaterThan(0);

      const txCount = await Transaction.countDocuments({ runId });
      expect(txCount).toBeGreaterThan(0);
      
      const resultsCount = await ReconciliationResult.countDocuments({ runId });
      expect(resultsCount).toBeGreaterThan(0);
    });

    test('GET /report/:runId should fetch the JSON reconciliation report', async () => {
      const reconResponse = await request(app)
        .post('/reconcile')
        .send({})
        .expect(200);

      const runId = reconResponse.body.runId;

      const reportResponse = await request(app)
        .get(`/report/${runId}`)
        .expect(200);

      expect(reportResponse.body.run).toBeDefined();
      expect(reportResponse.body.results).toBeInstanceOf(Array);
      expect(reportResponse.body.results.length).toBeGreaterThan(0);

      const firstResult = reportResponse.body.results[0];
      expect(firstResult.status).toBeDefined();
      expect(firstResult.reason).toBeDefined();
    });

    test('GET /report/:runId?format=csv should stream a CSV report download', async () => {
      const reconResponse = await request(app)
        .post('/reconcile')
        .send({})
        .expect(200);

      const runId = reconResponse.body.runId;

      const csvResponse = await request(app)
        .get(`/report/${runId}`)
        .query({ format: 'csv' })
        .expect(200)
        .expect('Content-Type', /text\/csv/);

      expect(csvResponse.text).toContain('Reconciliation Status');
      expect(csvResponse.text).toContain('Reconciliation Reason');
      expect(csvResponse.text).toContain('User Transaction ID');
      expect(csvResponse.text).toContain('Exchange Transaction ID');
    });

    test('GET /report/:runId/summary should retrieve just the summary numbers', async () => {
      const reconResponse = await request(app)
        .post('/reconcile')
        .send({})
        .expect(200);

      const runId = reconResponse.body.runId;

      const summaryResponse = await request(app)
        .get(`/report/${runId}/summary`)
        .expect(200);

      expect(summaryResponse.body.runId).toBe(runId);
      expect(summaryResponse.body.status).toBe('completed');
      expect(summaryResponse.body.summary).toBeDefined();
      expect(summaryResponse.body.summary.matchedCount).toBeDefined();
    });

    test('GET /report/:runId/unmatched should fetch only unmatched and invalid entries', async () => {
      const reconResponse = await request(app)
        .post('/reconcile')
        .send({})
        .expect(200);

      const runId = reconResponse.body.runId;

      const unmatchedResponse = await request(app)
        .get(`/report/${runId}/unmatched`)
        .expect(200);

      expect(unmatchedResponse.body.runId).toBe(runId);
      expect(unmatchedResponse.body.results).toBeInstanceOf(Array);
      
      unmatchedResponse.body.results.forEach((res: any) => {
        expect(['unmatched_user', 'unmatched_exchange']).toContain(res.status);
      });
    });

    test('GET /runs should fetch historical runs sorted by date desc', async () => {
      await request(app).post('/reconcile').send({});

      const runsResponse = await request(app)
        .get('/runs')
        .expect(200);

      expect(runsResponse.body).toBeInstanceOf(Array);
      expect(runsResponse.body.length).toBeGreaterThan(0);
      expect(runsResponse.body[0].status).toBe('completed');
    });
  });
});

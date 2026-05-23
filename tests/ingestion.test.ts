const { validateAndNormalize } = require('../src/services/ingestionService');

describe('Ingestion Validation and Normalization Tests', () => {
  let encounteredIds: Set<string>;

  beforeEach(() => {
    encounteredIds = new Set<string>();
  });

  test('should validate a clean, correct transaction row', () => {
    const record = {
      transaction_id: 'USR-001',
      timestamp: '2024-03-01T09:00:00Z',
      type: 'BUY',
      asset: 'BTC',
      quantity: '0.5',
      price_usd: '62000.00',
      fee: '0.0005',
      note: 'Monthly DCA'
    };

    const result = validateAndNormalize(record, encounteredIds);
    
    expect(result.isValid).toBe(true);
    expect(result.isDuplicate).toBe(false);
    expect(result.validationErrors).toHaveLength(0);
    expect(result.normalized.transactionId).toBe('USR-001');
    expect(result.normalized.timestamp).toBeInstanceOf(Date);
    expect(result.normalized.type).toBe('BUY');
    expect(result.normalized.asset).toBe('BTC');
    expect(result.normalized.quantity).toBe(0.5);
    expect(result.normalized.priceUsd).toBe(62000.00);
    expect(result.normalized.fee).toBe(0.0005);
    expect(result.normalized.note).toBe('Monthly DCA');
  });

  test('should flag a duplicate transaction ID in the same file', () => {
    const record1 = { transaction_id: 'USR-001', timestamp: '2024-03-01T09:00:00Z', type: 'BUY', asset: 'BTC', quantity: '0.5' };
    const record2 = { transaction_id: 'USR-001', timestamp: '2024-03-01T09:00:00Z', type: 'BUY', asset: 'BTC', quantity: '0.5' };

    const result1 = validateAndNormalize(record1, encounteredIds);
    expect(result1.isValid).toBe(true);
    expect(result1.isDuplicate).toBe(false);

    const result2 = validateAndNormalize(record2, encounteredIds);
    expect(result2.isValid).toBe(false);
    expect(result2.isDuplicate).toBe(true);
    expect(result2.validationErrors[0]).toContain('Duplicate transaction ID');
  });

  test('should flag a malformed or incomplete timestamp', () => {
    const record = { transaction_id: 'USR-018', timestamp: '2024-03-09T', type: 'SELL', asset: 'ETH', quantity: '0.3' };
    const result = validateAndNormalize(record, encounteredIds);

    expect(result.isValid).toBe(false);
    expect(result.validationErrors[0]).toContain('Malformed or incomplete timestamp');
    expect(result.normalized.timestamp).toBeNull();
  });

  test('should flag negative quantities', () => {
    const record = { transaction_id: 'USR-019', timestamp: '2024-03-10T08:00:00Z', type: 'BUY', asset: 'BTC', quantity: '-0.1' };
    const result = validateAndNormalize(record, encounteredIds);

    expect(result.isValid).toBe(false);
    expect(result.validationErrors[0]).toContain('must be greater than zero');
    expect(result.normalized.quantity).toBe(-0.1);
  });

  test('should flag non-numeric quantities', () => {
    const record = { transaction_id: 'USR-100', timestamp: '2024-03-10T08:00:00Z', type: 'BUY', asset: 'BTC', quantity: 'abc' };
    const result = validateAndNormalize(record, encounteredIds);

    expect(result.isValid).toBe(false);
    expect(result.validationErrors[0]).toContain('is not a number');
  });

  test('should flag invalid or missing transaction types', () => {
    const record1 = { transaction_id: 'USR-101', timestamp: '2024-03-10T08:00:00Z', type: 'HOLD', asset: 'BTC', quantity: '0.5' };
    const result1 = validateAndNormalize(record1, encounteredIds);
    expect(result1.isValid).toBe(false);
    expect(result1.validationErrors[0]).toContain('Invalid transaction type');

    const record2 = { transaction_id: 'USR-102', timestamp: '2024-03-10T08:00:00Z', type: '', asset: 'BTC', quantity: '0.5' };
    const result2 = validateAndNormalize(record2, encounteredIds);
    expect(result2.isValid).toBe(false);
    expect(result2.validationErrors[0]).toContain('type is missing');
  });

  test('should normalize asset symbols case-insensitively', () => {
    const record = { transaction_id: 'USR-103', timestamp: '2024-03-10T08:00:00Z', type: 'BUY', asset: 'bitcoin', quantity: '0.5' };
    const result = validateAndNormalize(record, encounteredIds);

    expect(result.isValid).toBe(true);
    expect(result.normalized.asset).toBe('BITCOIN');
  });
});

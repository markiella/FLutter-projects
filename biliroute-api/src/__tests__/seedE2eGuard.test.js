const { databaseName, assertTestDatabase } = require('../scripts/seedE2e');

describe('e2e seed guard: only a database whose name ends in "_e2e"', () => {
  test('reads the database name from the URI', () => {
    expect(databaseName('mongodb://localhost:27017/biliroute_e2e')).toBe('biliroute_e2e');
    expect(databaseName('mongodb://user:pw@host:27017/biliroute_e2e?authSource=admin')).toBe('biliroute_e2e');
    expect(databaseName('mongodb+srv://cluster.example.net/biliroute')).toBe('biliroute');
    expect(databaseName('mongodb://localhost:27017')).toBe('');
  });

  test('refuses the live database, a missing name and look-alikes', () => {
    expect(() => assertTestDatabase('mongodb://localhost:27017/biliroute')).toThrow(/_e2e/);
    expect(() => assertTestDatabase('mongodb://localhost:27017/')).toThrow(/_e2e/);
    expect(() => assertTestDatabase('mongodb://localhost:27017/biliroute_e2e_copy')).toThrow(/_e2e/);
    expect(() => assertTestDatabase('mongodb://localhost:27017/e2e_biliroute')).toThrow(/_e2e/);
    expect(assertTestDatabase('mongodb://localhost:27017/biliroute_e2e')).toBe('biliroute_e2e');
  });
});

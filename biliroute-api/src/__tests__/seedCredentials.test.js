const { resolveSeedAccounts, passwordProblems } = require('../seeds/seedCredentials');

const STRONG = 'Str0ng!Passw0rd';

describe('seed credentials (B-03)', () => {
  test('refuses when ADMIN_PASSWORD is missing', () => {
    expect(() => resolveSeedAccounts({})).toThrow(/ADMIN_PASSWORD/);
  });

  test.each(['short1!A', 'alllowercase123!', 'ALLUPPERCASE123!', 'NoDigitsHere!!', 'NoSymbols12345'])(
    'refuses weak ADMIN_PASSWORD %s',
    (pw) => {
      expect(passwordProblems(pw).length).toBeGreaterThan(0);
      expect(() => resolveSeedAccounts({ ADMIN_PASSWORD: pw })).toThrow(/not strong enough/);
    }
  );

  test('accepts a strong admin password and reads email/name from env', () => {
    const r = resolveSeedAccounts({ ADMIN_PASSWORD: STRONG, ADMIN_EMAIL: ' Boss@Example.org ', ADMIN_FULLNAME: 'Boss' });
    expect(r.admin).toEqual({ email: 'boss@example.org', fullName: 'Boss', password: STRONG });
  });

  test('no demo tourist in production, even with a password', () => {
    const r = resolveSeedAccounts({ ADMIN_PASSWORD: STRONG, NODE_ENV: 'production', DEMO_TOURIST_PASSWORD: STRONG });
    expect(r.tourist).toBeNull();
    expect(r.touristSkipReason).toMatch(/production/);
  });

  test('no demo tourist when DEMO_TOURIST_PASSWORD is not set', () => {
    const r = resolveSeedAccounts({ ADMIN_PASSWORD: STRONG, NODE_ENV: 'development' });
    expect(r.tourist).toBeNull();
    expect(r.touristSkipReason).toMatch(/DEMO_TOURIST_PASSWORD/);
  });

  test('demo tourist outside production with a strong password', () => {
    const r = resolveSeedAccounts({ ADMIN_PASSWORD: STRONG, NODE_ENV: 'development', DEMO_TOURIST_PASSWORD: 'An0ther#Secret' });
    expect(r.tourist).toMatchObject({ email: 'tourist@biliroute.com', password: 'An0ther#Secret' });
  });

  test('refuses a weak DEMO_TOURIST_PASSWORD', () => {
    expect(() => resolveSeedAccounts({ ADMIN_PASSWORD: STRONG, DEMO_TOURIST_PASSWORD: 'weak' })).toThrow(/DEMO_TOURIST_PASSWORD/);
  });
});

/**
 * Accounts the seeder creates, read only from the environment (B-03).
 * No password is written in the code: the seeder refuses to run without a strong
 * ADMIN_PASSWORD, and the demo tourist is created only outside production and only
 * when DEMO_TOURIST_PASSWORD is set (and strong).
 */

const MIN_LENGTH = 12;

/** Returns the reasons a password is not strong enough (empty when it is). */
const passwordProblems = (password) => {
  const problems = [];
  if (typeof password !== 'string' || password.length === 0) return ['it is not set'];
  if (password.length < MIN_LENGTH) problems.push(`it has fewer than ${MIN_LENGTH} characters`);
  if (!/[a-z]/.test(password)) problems.push('it has no lowercase letter');
  if (!/[A-Z]/.test(password)) problems.push('it has no uppercase letter');
  if (!/[0-9]/.test(password)) problems.push('it has no digit');
  if (!/[^A-Za-z0-9]/.test(password)) problems.push('it has no symbol');
  return problems;
};

/**
 * Works out the seed accounts from `env` (usually process.env).
 * Throws an Error describing what to fix when ADMIN_PASSWORD (or a set
 * DEMO_TOURIST_PASSWORD) is missing or weak.
 * Returns { admin: {email, fullName, password}, tourist: {...} | null, touristSkipReason }.
 */
const resolveSeedAccounts = (env = process.env) => {
  const adminProblems = passwordProblems(env.ADMIN_PASSWORD);
  if (adminProblems.length) {
    throw new Error(
      `Seeding refused: ADMIN_PASSWORD in .env is not strong enough (${adminProblems.join(', ')}). ` +
        `Set ADMIN_PASSWORD to at least ${MIN_LENGTH} characters with upper and lower case letters, a digit and a symbol.`
    );
  }

  const admin = {
    email: (env.ADMIN_EMAIL || 'admin@biliroute.com').trim().toLowerCase(),
    fullName: env.ADMIN_FULLNAME || 'BiliRoute Administrator',
    password: env.ADMIN_PASSWORD,
  };

  let tourist = null;
  let touristSkipReason = null;
  if (env.NODE_ENV === 'production') {
    touristSkipReason = 'NODE_ENV is production';
  } else if (!env.DEMO_TOURIST_PASSWORD) {
    touristSkipReason = 'DEMO_TOURIST_PASSWORD is not set';
  } else {
    const touristProblems = passwordProblems(env.DEMO_TOURIST_PASSWORD);
    if (touristProblems.length) {
      throw new Error(
        `Seeding refused: DEMO_TOURIST_PASSWORD in .env is not strong enough (${touristProblems.join(', ')}).`
      );
    }
    tourist = {
      email: (env.DEMO_TOURIST_EMAIL || 'tourist@biliroute.com').trim().toLowerCase(),
      fullName: 'Juan Dela Cruz',
      password: env.DEMO_TOURIST_PASSWORD,
    };
  }

  return { admin, tourist, touristSkipReason };
};

module.exports = { resolveSeedAccounts, passwordProblems, MIN_LENGTH };

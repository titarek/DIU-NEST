export const TRIMESTER_DURATION_MONTHS = 4;
export const DEFAULT_TRIMESTER_FEE_BDT = 18000;
export const EXPIRING_SOON_DAYS = 14;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function toIsoDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * Computes a 4-month trimester period from a reference date.
 * DIU Trimesters:
 * - Spring: Jan 1 – Apr 30
 * - Summer: May 1 – Aug 31
 * - Fall:   Sep 1 – Dec 31
 */
export function getTrimesterPeriod(referenceDate = new Date(), customTrimesterName = null) {
  const d = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const year = safeDate.getUTCFullYear();
  const month = safeDate.getUTCMonth(); // 0..11

  let term = 'Spring';
  let startMonth = 0;
  if (month >= 4 && month <= 7) {
    term = 'Summer';
    startMonth = 4;
  } else if (month >= 8) {
    term = 'Fall';
    startMonth = 8;
  }

  const startDate = new Date(Date.UTC(year, startMonth, 1));
  const endDate = new Date(Date.UTC(year, startMonth + TRIMESTER_DURATION_MONTHS, 0));
  const nextDueDate = new Date(Date.UTC(year, startMonth + TRIMESTER_DURATION_MONTHS, 1));

  return {
    trimesterName: customTrimesterName || `${term} ${year}`,
    paymentPeriodStart: toIsoDate(startDate),
    paymentPeriodEnd: toIsoDate(endDate),
    seatValidUntil: toIsoDate(endDate),
    nextPaymentDueDate: toIsoDate(nextDueDate)
  };
}

/**
 * Calculates the exact validity end date by adding 4 months from a period start date.
 */
export function calculateSeatValidUntil(periodStart, months = TRIMESTER_DURATION_MONTHS) {
  const d = new Date(periodStart);
  if (Number.isNaN(d.getTime())) {
    return getTrimesterPeriod(new Date()).seatValidUntil;
  }
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 0));
  return toIsoDate(end);
}

/**
 * Computes the next trimester period for seat renewal.
 * If currentValidUntil is in the future, starts the next day; otherwise starts from the current trimester.
 */
export function computeNextTrimesterPeriod(currentValidUntil, customTrimesterName = null, now = new Date()) {
  if (currentValidUntil) {
    const validDate = new Date(currentValidUntil);
    if (!Number.isNaN(validDate.getTime()) && validDate >= now) {
      const nextDay = new Date(Date.UTC(validDate.getUTCFullYear(), validDate.getUTCMonth(), validDate.getUTCDate() + 1));
      return getTrimesterPeriod(nextDay, customTrimesterName);
    }
  }
  return getTrimesterPeriod(now, customTrimesterName);
}

/**
 * Returns true if the paid period is still valid (today <= seatValidUntil).
 */
export function isSeatPaymentActive(seatValidUntil, now = new Date()) {
  if (!seatValidUntil) return false;
  const expiry = new Date(seatValidUntil);
  if (Number.isNaN(expiry.getTime())) return false;
  const todayStr = toIsoDate(now);
  const expiryStr = toIsoDate(expiry);
  return Boolean(expiryStr && todayStr && expiryStr >= todayStr);
}

/**
 * Classifies seat payment validity: 'active' | 'expiring_soon' | 'expired' | 'unpaid'
 */
export function getOccupancyPaymentStatus(seatValidUntil, now = new Date()) {
  if (!seatValidUntil) return 'unpaid';
  const expiry = new Date(seatValidUntil);
  if (Number.isNaN(expiry.getTime())) return 'unpaid';

  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const expiryUtc = Date.UTC(expiry.getUTCFullYear(), expiry.getUTCMonth(), expiry.getUTCDate());
  const diffDays = Math.floor((expiryUtc - todayUtc) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'expired';
  if (diffDays <= EXPIRING_SOON_DAYS) return 'expiring_soon';
  return 'active';
}

/**
 * Validates that a payment covers a full 4-month trimester and rejects partial/monthly payments.
 */
export function validateTrimesterPayment({
  amount,
  expectedTrimesterFee = DEFAULT_TRIMESTER_FEE_BDT,
  feeType = 'trimester_rent',
  trimesterName = ''
}) {
  const errors = [];
  const numAmount = Number(amount);
  const minRequired = Number(expectedTrimesterFee) || DEFAULT_TRIMESTER_FEE_BDT;

  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    errors.push('Payment amount must be a positive number.');
  }

  if (['trimester_rent', 'trimester_renewal'].includes(feeType) && numAmount < minRequired) {
    errors.push(
      `Full trimester payment of at least BDT ${minRequired.toLocaleString()} (4 months) is required. Partial or monthly payments are not accepted.`
    );
  }

  if (feeType === 'monthly_rent') {
    errors.push('Monthly rent payments are no longer supported. Please submit a full 4-month trimester payment.');
  }

  if (trimesterName !== undefined && trimesterName !== null && String(trimesterName).trim().length > 0 && String(trimesterName).trim().length < 4) {
    errors.push('Trimester name must be a valid term label (e.g., Fall 2026).');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

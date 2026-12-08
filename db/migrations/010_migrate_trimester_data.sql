-- ============================================================================
-- Migration: 010_migrate_trimester_data.sql
-- Purpose:   Safely backfill existing payments, allocations, halls, rooms,
--            and fee_structures from monthly (4500) to trimester (18000) values.
-- ============================================================================

-- 1. Migrate hall fixed_rent_bdt / trimester_fee_bdt (4500 monthly -> 18000 trimester)
UPDATE halls
SET fixed_rent_bdt = 18000
WHERE fixed_rent_bdt = 4500;

UPDATE halls
SET trimester_fee_bdt = COALESCE(NULLIF(fixed_rent_bdt, 0), 18000)
WHERE trimester_fee_bdt IS NULL OR trimester_fee_bdt = 4500;

-- 2. Migrate rooms.trimester_rent from monthly_rent * 4 where not yet set
UPDATE rooms
SET trimester_rent = CASE
  WHEN monthly_rent = 4500.00 THEN 18000.00
  ELSE ROUND(monthly_rent * 4, 2)
END
WHERE trimester_rent IS NULL;

-- 3. Migrate fee_structures from monthly_rent to trimester_rent (4x amount)
UPDATE fee_structures
SET fee_type = 'trimester_rent'::fee_type_enum,
    amount = CASE
      WHEN amount = 4500.00 THEN 18000.00
      ELSE ROUND(amount * 4, 2)
    END
WHERE fee_type = 'monthly_rent'::fee_type_enum;

-- 4. Migrate existing payments: convert any 4500.00 / monthly_rent rows to 18000.00 trimester_rent
--    and backfill trimester_name, payment_period_start, payment_period_end, seat_valid_until
UPDATE payments
SET fee_type = CASE
      WHEN fee_type = 'monthly_rent'::fee_type_enum THEN 'trimester_rent'::fee_type_enum
      ELSE fee_type
    END,
    amount = CASE
      WHEN amount = 4500.00 THEN 18000.00
      ELSE amount
    END,
    trimester_name = COALESCE(
      trimester_name,
      CASE
        WHEN EXTRACT(MONTH FROM created_at) BETWEEN 1 AND 4 THEN 'Spring ' || EXTRACT(YEAR FROM created_at)::INT
        WHEN EXTRACT(MONTH FROM created_at) BETWEEN 5 AND 8 THEN 'Summer ' || EXTRACT(YEAR FROM created_at)::INT
        ELSE 'Fall ' || EXTRACT(YEAR FROM created_at)::INT
      END
    ),
    payment_period_start = COALESCE(
      payment_period_start,
      CASE
        WHEN EXTRACT(MONTH FROM created_at) BETWEEN 1 AND 4 THEN MAKE_DATE(EXTRACT(YEAR FROM created_at)::INT, 1, 1)
        WHEN EXTRACT(MONTH FROM created_at) BETWEEN 5 AND 8 THEN MAKE_DATE(EXTRACT(YEAR FROM created_at)::INT, 5, 1)
        ELSE MAKE_DATE(EXTRACT(YEAR FROM created_at)::INT, 9, 1)
      END
    ),
    payment_period_end = COALESCE(
      payment_period_end,
      CASE
        WHEN EXTRACT(MONTH FROM created_at) BETWEEN 1 AND 4 THEN MAKE_DATE(EXTRACT(YEAR FROM created_at)::INT, 4, 30)
        WHEN EXTRACT(MONTH FROM created_at) BETWEEN 5 AND 8 THEN MAKE_DATE(EXTRACT(YEAR FROM created_at)::INT, 8, 31)
        ELSE MAKE_DATE(EXTRACT(YEAR FROM created_at)::INT, 12, 31)
      END
    ),
    seat_valid_until = COALESCE(
      seat_valid_until,
      CASE
        WHEN EXTRACT(MONTH FROM created_at) BETWEEN 1 AND 4 THEN MAKE_DATE(EXTRACT(YEAR FROM created_at)::INT, 4, 30)
        WHEN EXTRACT(MONTH FROM created_at) BETWEEN 5 AND 8 THEN MAKE_DATE(EXTRACT(YEAR FROM created_at)::INT, 8, 31)
        ELSE MAKE_DATE(EXTRACT(YEAR FROM created_at)::INT, 12, 31)
      END
    );

-- 5. Backfill allocations.seat_valid_until and current_trimester from latest successful payment
UPDATE allocations al
SET seat_valid_until = sub.seat_valid_until,
    current_trimester = sub.trimester_name,
    last_payment_id = sub.id
FROM (
  SELECT DISTINCT ON (allocation_id)
    id, allocation_id, trimester_name, seat_valid_until
  FROM payments
  WHERE status = 'success'::payment_status
    AND seat_valid_until IS NOT NULL
  ORDER BY allocation_id, seat_valid_until DESC, created_at DESC
) sub
WHERE al.id = sub.allocation_id
  AND al.seat_valid_until IS NULL;

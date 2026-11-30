BEGIN;

ALTER TABLE app.sale_payments
  ADD COLUMN IF NOT EXISTS tender_currency text NOT NULL DEFAULT 'MXN',
  ADD COLUMN IF NOT EXISTS tender_amount numeric(14,4);

UPDATE app.sale_payments
SET tender_amount = amount
WHERE tender_amount IS NULL;

ALTER TABLE app.sale_payments
  ALTER COLUMN tender_amount SET NOT NULL;

ALTER TABLE app.open_account_payments
  ADD COLUMN IF NOT EXISTS tender_currency text NOT NULL DEFAULT 'MXN',
  ADD COLUMN IF NOT EXISTS tender_amount numeric(14,4);

UPDATE app.open_account_payments
SET tender_amount = amount
WHERE tender_amount IS NULL;

ALTER TABLE app.open_account_payments
  ALTER COLUMN tender_amount SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sale_payments'::regclass
      AND conname = 'sale_payments_tender_currency_check'
  ) THEN
    ALTER TABLE app.sale_payments
      ADD CONSTRAINT sale_payments_tender_currency_check
      CHECK (tender_currency IN ('MXN', 'USD'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sale_payments'::regclass
      AND conname = 'sale_payments_tender_amount_check'
  ) THEN
    ALTER TABLE app.sale_payments
      ADD CONSTRAINT sale_payments_tender_amount_check
      CHECK (tender_amount > 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sale_payments'::regclass
      AND conname = 'sale_payments_usd_cash_check'
  ) THEN
    ALTER TABLE app.sale_payments
      ADD CONSTRAINT sale_payments_usd_cash_check
      CHECK (tender_currency = 'MXN' OR payment_method = 'cash');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.open_account_payments'::regclass
      AND conname = 'open_account_payments_tender_currency_check'
  ) THEN
    ALTER TABLE app.open_account_payments
      ADD CONSTRAINT open_account_payments_tender_currency_check
      CHECK (tender_currency IN ('MXN', 'USD'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.open_account_payments'::regclass
      AND conname = 'open_account_payments_tender_amount_check'
  ) THEN
    ALTER TABLE app.open_account_payments
      ADD CONSTRAINT open_account_payments_tender_amount_check
      CHECK (tender_amount > 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.open_account_payments'::regclass
      AND conname = 'open_account_payments_usd_cash_check'
  ) THEN
    ALTER TABLE app.open_account_payments
      ADD CONSTRAINT open_account_payments_usd_cash_check
      CHECK (tender_currency = 'MXN' OR payment_method = 'cash');
  END IF;
END $$;

COMMIT;

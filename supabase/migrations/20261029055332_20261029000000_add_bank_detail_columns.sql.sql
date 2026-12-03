-- Add structured bank/payment detail columns to wallet_payment_methods
-- so SA Banks can store bank name, account holder, account number, and branch code
-- alongside the existing account_detail text field used by PayPal and Volet.

ALTER TABLE public.wallet_payment_methods
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS account_holder text,
  ADD COLUMN IF NOT EXISTS account_number text,
  ADD COLUMN IF NOT EXISTS branch_code text;

-- Allow soft-deleting a payment method so players can remove old saved methods
ALTER TABLE public.wallet_payment_methods
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- Migration: Client Updates - Typology, 9 Masters, and Dispatch Extensions
-- Matches client handwritten notes (November 2026)

-- 1. Master ⑥: Consumables
CREATE TABLE IF NOT EXISTS public.consumables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  default_unit public.unit_type NOT NULL DEFAULT 'pcs',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Master ⑦: Print Part Categories (3D Printed Parts)
CREATE TABLE IF NOT EXISTS public.print_part_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Master ⑧: Delivery Partners
CREATE TABLE IF NOT EXISTS public.delivery_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Master ⑨: Payment Channels
CREATE TABLE IF NOT EXISTS public.payment_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. System Settings (for dynamic site password and configuration)
CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Add columns to transactions for typology, LR, delivery, payment & parts files
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS typology text NOT NULL DEFAULT 'lamps',
  ADD COLUMN IF NOT EXISTS lr_number text,
  ADD COLUMN IF NOT EXISTS other_customer_name text,
  ADD COLUMN IF NOT EXISTS consumable_id uuid REFERENCES public.consumables(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS print_part_category_id uuid REFERENCES public.print_part_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delivery_partner_id uuid REFERENCES public.delivery_partners(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_channel_id uuid REFERENCES public.payment_channels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS paid_by text,
  ADD COLUMN IF NOT EXISTS parts_file_url text,
  ADD COLUMN IF NOT EXISTS parts_file_confirmed boolean NOT NULL DEFAULT false;

-- 7. Enable RLS and grant service_role permissions
ALTER TABLE public.consumables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_part_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.consumables, public.print_part_categories, public.delivery_partners,
  public.payment_channels, public.app_settings TO service_role;

-- 8. Seed Initial Master Data
INSERT INTO public.consumables (name, default_unit) VALUES
  ('Packaging Box - Large', 'pcs'),
  ('Packaging Box - Medium', 'pcs'),
  ('Packaging Box - Small', 'pcs'),
  ('Bubble Wrap Roll', 'rolls'),
  ('Brown Packing Tape', 'rolls'),
  ('Fragile Packing Tape', 'rolls'),
  ('E27 Lamp Holder / Socket', 'pcs'),
  ('2-Pin Power Cable with Switch', 'pcs'),
  ('LED Bulb 9W Warm White', 'pcs'),
  ('M3 Screws & Nuts Kit', 'sets')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.print_part_categories (name) VALUES
  ('Custom 3D Parts'),
  ('Lithophanes'),
  ('Lamp Base & Bracket Mounts'),
  ('Architectural Scale Models'),
  ('Industrial Prototyping Parts'),
  ('Replacement Mechanical Components')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.delivery_partners (name) VALUES
  ('Delhivery'),
  ('Blue Dart'),
  ('DTDC'),
  ('VRL Logistics'),
  ('Trackon Couriers'),
  ('Porter'),
  ('Local Courier / Hand Delivery')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.payment_channels (name) VALUES
  ('Bank Transfer / NEFT / RTGS'),
  ('UPI / GPay / PhonePe'),
  ('Cash on Delivery (COD)'),
  ('Cash in Hand'),
  ('Cheque Payment'),
  ('Razorpay / Online Gateway')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.app_settings (key, value) VALUES
  ('site_password', 'SSLD123')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

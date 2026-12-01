-- ============================================================
-- Studio Nova – Full Database Schema
-- Generated: 2026-11-30 (Updated with Client Hand Notes Spec)
-- Source of truth: supabase/migrations/
-- Apply via: supabase db push OR run migrations in Supabase SQL editor
-- ============================================================

-- ── Enum Types ──────────────────────────────────────────────
CREATE TYPE public.txn_type AS ENUM ('received', 'used', 'printed', 'sold', 'return');
CREATE TYPE public.unit_type AS ENUM ('kg', 'g', 'pcs', 'metres', 'rolls', 'sets');

-- ── Master Tables (1 to 9) ───────────────────────────────────

-- ① Master 1: Products / Lamps
CREATE TABLE public.products (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  sku        text        NOT NULL UNIQUE,
  name       text        NOT NULL,
  size       text,
  variant    text,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ② Master 2: Raw Materials / Filaments
CREATE TABLE public.materials (
  id           uuid             PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text             NOT NULL UNIQUE,
  default_unit public.unit_type NOT NULL DEFAULT 'rolls',
  active       boolean          NOT NULL DEFAULT true,
  created_at   timestamptz      NOT NULL DEFAULT now()
);

-- ③ Master 3: Sales Channels (Online Marketplaces + General)
CREATE TABLE public.channels (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL UNIQUE,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ④ Master 4: B2B Customers
CREATE TABLE public.customers (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL UNIQUE,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ⑤ Master 5: Operators & Roles
CREATE TABLE public.operators (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL UNIQUE,
  role       text        NOT NULL DEFAULT 'staff',
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ⑥ Master 6: Consumables (Packaging, electricals, accessories)
CREATE TABLE public.consumables (
  id           uuid             PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text             NOT NULL UNIQUE,
  default_unit public.unit_type NOT NULL DEFAULT 'pcs',
  active       boolean          NOT NULL DEFAULT true,
  created_at   timestamptz      NOT NULL DEFAULT now()
);

-- ⑦ Master 7: Print Part Categories (3D Printed Parts)
CREATE TABLE public.print_part_categories (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL UNIQUE,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ⑧ Master 8: Delivery Partners
CREATE TABLE public.delivery_partners (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL UNIQUE,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ⑨ Master 9: Payment Channels
CREATE TABLE public.payment_channels (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL UNIQUE,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── Bill of Materials ────────────────────────────────────────
CREATE TABLE public.bom_lines (
  id          uuid             PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid             NOT NULL REFERENCES public.products(id)  ON DELETE CASCADE,
  material_id uuid             NOT NULL REFERENCES public.materials(id) ON DELETE CASCADE,
  qty         numeric          NOT NULL DEFAULT 0,
  unit        public.unit_type NOT NULL DEFAULT 'pcs',
  created_at  timestamptz      NOT NULL DEFAULT now(),
  UNIQUE (product_id, material_id)
);

-- ── System Settings (dynamic admin password & config) ─────────
CREATE TABLE public.app_settings (
  key        text        PRIMARY KEY,
  value      text        NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ── Transaction Sequences ────────────────────────────────────
CREATE SEQUENCE public.txn_seq;
CREATE SEQUENCE public.rev_seq;

-- ── Core Ledger ──────────────────────────────────────────────
CREATE TABLE public.transactions (
  id                    uuid             PRIMARY KEY DEFAULT gen_random_uuid(),
  ref                   text             NOT NULL UNIQUE,
  type                  public.txn_type  NOT NULL,
  typology              text             NOT NULL DEFAULT 'lamps', -- 'lamps' | 'print_parts'
  occurred_on           date             NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kolkata')::date,

  -- Item Links
  product_id            uuid             REFERENCES public.products(id)  ON DELETE SET NULL,
  material_id           uuid             REFERENCES public.materials(id) ON DELETE SET NULL,
  consumable_id         uuid             REFERENCES public.consumables(id) ON DELETE SET NULL,
  print_part_category_id uuid            REFERENCES public.print_part_categories(id) ON DELETE SET NULL,

  -- Quantity
  qty                   numeric          NOT NULL,
  unit                  public.unit_type,
  unit_price            numeric,

  -- Sales & B2B Channels
  channel_id            uuid             REFERENCES public.channels(id)  ON DELETE SET NULL,
  customer_id           uuid             REFERENCES public.customers(id) ON DELETE SET NULL,
  other_customer_name   text,
  order_number          text,
  order_date            date,
  invoice_item          text,            -- INV*
  lr_number             text,            -- LR*
  delivery_partner_id   uuid             REFERENCES public.delivery_partners(id) ON DELETE SET NULL,
  delivered_by          text,            -- String or partner name fallback
  delivery_ref_no       text,
  dispatch_number       text,
  payment_channel_id    uuid             REFERENCES public.payment_channels(id) ON DELETE SET NULL,
  paid_by               text,

  -- Dispatch fulfillment checkboxes & photos
  tick_item_photo       boolean          NOT NULL DEFAULT false,
  tick_send_tracking    boolean          NOT NULL DEFAULT false,
  tick_send_invoice     boolean          NOT NULL DEFAULT false,
  tick_sent             boolean          NOT NULL DEFAULT false,
  tick_return           boolean          NOT NULL DEFAULT false,
  photo_url             text,

  -- Parts specific files
  parts_file_url        text,
  parts_file_confirmed  boolean          NOT NULL DEFAULT false,

  -- Condition & Notes
  reason                text,
  condition             text,            -- 'Resellable' | 'Damaged' | 'Repairable'
  notes                 text,

  -- Audit & Tracking
  added_by              uuid             REFERENCES public.operators(id) ON DELETE SET NULL,
  reversal_of           uuid             REFERENCES public.transactions(id) ON DELETE SET NULL,
  edited                boolean          NOT NULL DEFAULT false,
  voided                boolean          NOT NULL DEFAULT false,
  created_at            timestamptz      NOT NULL DEFAULT now()
);

CREATE INDEX transactions_occurred_on_idx ON public.transactions (occurred_on DESC);
CREATE INDEX transactions_type_idx        ON public.transactions (type);
CREATE INDEX transactions_typology_idx    ON public.transactions (typology);

-- ── Audit Log ────────────────────────────────────────────────
CREATE TABLE public.audit_log (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  action     text        NOT NULL,
  entity     text        NOT NULL,
  entity_id  text,
  detail     jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_created_at_idx ON public.audit_log (created_at DESC);

-- ── Row Level Security ───────────────────────────────────────
ALTER TABLE public.products              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operators             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consumables           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_part_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_partners     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_channels      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bom_lines             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log             ENABLE ROW LEVEL SECURITY;

-- ── Service Role Grants ──────────────────────────────────────
GRANT ALL ON public.products, public.materials, public.channels, public.customers,
  public.operators, public.consumables, public.print_part_categories,
  public.delivery_partners, public.payment_channels, public.bom_lines,
  public.app_settings, public.transactions, public.audit_log
  TO service_role;

GRANT USAGE, SELECT ON SEQUENCE public.txn_seq, public.rev_seq TO service_role;

-- ── Seed: Initial Operators ──────────────────────────────────
INSERT INTO public.operators (name, role) VALUES ('Admin', 'admin')
ON CONFLICT (name) DO NOTHING;

-- ── Seed: Initial Settings ───────────────────────────────────
INSERT INTO public.app_settings (key, value) VALUES ('site_password', 'SSLD123')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

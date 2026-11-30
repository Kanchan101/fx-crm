-- My Performance: revenue achieved and target per member per month (financial year history). Additive and safe to re-run.
CREATE TABLE IF NOT EXISTS member_monthly_revenue (
  member_id uuid NOT NULL REFERENCES team(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),   -- first day of the month
  achieved numeric,      -- rupees; when set, replaces joinings for that month
  target numeric,        -- rupees; when set, replaces the member's default monthly target for that month
  updated_by uuid REFERENCES team(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (member_id, month)
);
ALTER TABLE member_monthly_revenue ENABLE ROW LEVEL SECURITY;   -- not readable through Supabase's public API

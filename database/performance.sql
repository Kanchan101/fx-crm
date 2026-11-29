-- My Performance: private revenue targets and one offer record per joining. Additive; already applied in Supabase.
CREATE TABLE IF NOT EXISTS member_targets (
  member_id uuid PRIMARY KEY REFERENCES team(id) ON DELETE CASCADE,
  monthly_revenue_target numeric NOT NULL DEFAULT 0,   -- rupees; quarterly target = 3x
  updated_by uuid REFERENCES team(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);
ALTER TABLE member_targets ENABLE ROW LEVEL SECURITY;   -- not readable through Supabase's public API
CREATE UNIQUE INDEX IF NOT EXISTS placements_pipeline_uidx ON placements (pipeline_id);
CREATE INDEX IF NOT EXISTS idx_pipeline_created ON pipeline (created_at);
CREATE INDEX IF NOT EXISTS idx_candidates_owner ON candidates (owner_id);

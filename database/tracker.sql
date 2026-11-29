-- Open Positions Tracker: extra fields on requirements (jobs). Additive and safe to re-run.
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS am_id uuid REFERENCES team(id) ON DELETE SET NULL;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS difficulty varchar(10);
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS spoc_id uuid REFERENCES client_spocs(id) ON DELETE SET NULL;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS date_assigned date;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS budget_note text;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS tracker_comment text;

-- Start AM as whoever created the requirement, and date assigned as the day it was created.
UPDATE jobs SET am_id = created_by WHERE am_id IS NULL AND created_by IS NOT NULL;
UPDATE jobs SET date_assigned = created_at::date WHERE date_assigned IS NULL;

-- Speeds up the weekly counts.
CREATE INDEX IF NOT EXISTS idx_status_history_job_time ON candidate_status_history (job_id, created_at);
CREATE INDEX IF NOT EXISTS idx_interviews_job_date ON interviews (job_id, interview_date);

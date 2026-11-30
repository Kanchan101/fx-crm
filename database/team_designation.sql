-- Team designation (job title shown under the name, e.g. HR Head). Additive and safe to re-run. Already applied in Supabase.
ALTER TABLE team ADD COLUMN IF NOT EXISTS designation varchar(100);

-- Kavita Kaushik: Super Admin and HR Head (applied 30 Nov 2026)
UPDATE team SET role = 'Super Admin', designation = 'HR Head', updated_at = NOW() WHERE email = 'kavita.kaushik@fxconsulting.in';

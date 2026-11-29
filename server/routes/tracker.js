// Open Positions Tracker — one row per requirement, editable inline by AMs.
// Weekly numbers are counted from candidate_status_history and interviews, so nobody types them.
const express = require('express');
const { query } = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

const STATUSES = ['Open', 'On Hold', 'Closed', 'Filled'];
const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
const DIFFICULTIES = ['L1', 'L2', 'L3'];

// GET /api/tracker?days=7&status=Active|All|Open|...&am_id=&client_id=&search=
router.get('/', authenticate, async (req, res) => {
  try {
    const days = Math.min(Math.max(parseInt(req.query.days) || 7, 1), 90);
    const { status = 'Active', am_id, client_id, search } = req.query;

    const params = [days];
    let where = 'WHERE 1=1';
    if (status === 'Active') where += ` AND j.status IN ('Open','On Hold')`;
    else if (status !== 'All') { params.push(status); where += ` AND j.status = $${params.length}`; }
    if (am_id === 'none') where += ' AND j.am_id IS NULL';
    else if (am_id) { params.push(am_id); where += ` AND j.am_id = $${params.length}`; }
    if (client_id) { params.push(client_id); where += ` AND j.client_id = $${params.length}`; }
    if (search) {
      params.push(`%${String(search).toLowerCase()}%`);
      where += ` AND (LOWER(j.title) LIKE $${params.length} OR LOWER(c.name) LIKE $${params.length} OR LOWER(COALESCE(j.skills,'')) LIKE $${params.length})`;
    }

    const hist = (cond) => `(SELECT COUNT(DISTINCT h.candidate_id) FROM candidate_status_history h
        WHERE h.job_id = j.id AND ${cond} AND h.created_at >= NOW() - make_interval(days => $1))`;

    const sql = `
      SELECT j.id, j.title, j.status, j.priority, j.difficulty, j.location, j.positions_count,
        COALESCE(j.date_assigned, j.created_at::date) AS date_assigned,
        j.exp_min, j.exp_max, j.ctc_min, j.ctc_max, j.budget_note, j.skills, j.tracker_comment,
        j.am_id, am.name AS am_name, j.client_id, c.name AS client_name,
        j.spoc_id, s.name AS spoc_name, c.spoc_name AS client_spoc_name,
        j.updated_at,
        ${hist(`h.new_status = 'Client Review Pending'`)} AS cv_submitted,
        ${hist(`h.new_status = 'Interview'`)} AS screen_selected,
        (SELECT COUNT(*) FROM interviews i WHERE i.job_id = j.id
           AND i.interview_date >= (NOW() - make_interval(days => $1))::date AND i.interview_date <= CURRENT_DATE) AS interviews_done,
        ${hist(`h.new_status IN ('Offered','Joined')`)} AS selected,
        ${hist(`h.new_status = 'Rejected'`)} AS rejected,
        (SELECT COUNT(*) FROM pipeline p WHERE p.job_id = j.id
           AND p.status NOT IN ('Rejected','Dropped','On Hold')) AS active_pipeline
      FROM jobs j
      JOIN clients c ON c.id = j.client_id
      LEFT JOIN team am ON am.id = j.am_id
      LEFT JOIN client_spocs s ON s.id = j.spoc_id
      ${where}
      ORDER BY am.name NULLS LAST,
        CASE j.priority WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END,
        c.name, j.title`;

    const rows = (await query(sql, params)).rows;

    // SPOC choices for every client on screen, so the SPOC cell can be a dropdown.
    const clientIds = [...new Set(rows.map(r => r.client_id))];
    let spocs = {};
    if (clientIds.length) {
      const sr = await query('SELECT id, client_id, name FROM client_spocs WHERE client_id = ANY($1) ORDER BY is_primary DESC, name', [clientIds]);
      for (const s of sr.rows) (spocs[s.client_id] = spocs[s.client_id] || []).push({ id: s.id, name: s.name });
    }

    res.json({ positions: rows, spocs, days });
  } catch (err) {
    console.error('Tracker list error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /api/tracker/:id — update one or more tracker fields.
const FIELDS = {
  status: v => STATUSES.includes(v) ? v : undefined,
  priority: v => PRIORITIES.includes(v) ? v : undefined,
  difficulty: v => v === '' || v === null ? null : DIFFICULTIES.includes(v) ? v : undefined,
  am_id: v => v || null,
  spoc_id: v => v || null,
  date_assigned: v => v ? (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined) : null,
  exp_min: v => v === '' || v === null ? null : Number.isFinite(+v) ? Math.round(+v) : undefined,
  exp_max: v => v === '' || v === null ? null : Number.isFinite(+v) ? Math.round(+v) : undefined,
  ctc_min: v => v === '' || v === null ? null : Number.isFinite(+v) ? +v : undefined,
  ctc_max: v => v === '' || v === null ? null : Number.isFinite(+v) ? +v : undefined,
  budget_note: v => v == null ? null : String(v).slice(0, 300),
  skills: v => v == null ? null : String(v).slice(0, 2000),
  tracker_comment: v => v == null ? null : String(v).slice(0, 2000),
  title: v => v && String(v).trim() ? String(v).trim().slice(0, 200) : undefined,
};

router.patch('/:id', authenticate, authorize('Super Admin', 'Account Manager'), async (req, res) => {
  try {
    const sets = [], params = [], changed = {};
    for (const [key, clean] of Object.entries(FIELDS)) {
      if (!(key in req.body)) continue;
      const v = clean(req.body[key]);
      if (v === undefined) return res.status(400).json({ error: `Invalid value for ${key}` });
      params.push(v); sets.push(`${key} = $${params.length}`); changed[key] = v;
    }
    if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
    params.push(req.params.id);
    const r = await query(`UPDATE jobs SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length} RETURNING id`, params);
    if (!r.rows.length) return res.status(404).json({ error: 'Not found' });
    await query('INSERT INTO activity_log (user_id, action, entity_type, entity_id, details) VALUES ($1,$2,$3,$4,$5)',
      [req.user.id, 'TRACKER_UPDATE', 'requirement', req.params.id, JSON.stringify(changed)]);
    res.json({ ok: true, updated: changed });
  } catch (err) {
    console.error('Tracker update error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;

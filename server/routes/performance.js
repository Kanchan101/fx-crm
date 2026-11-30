// My Performance: a personal dashboard for each team member.
// A member sees only their own page; Super Admins can open anyone's page and manage targets.
//
// Definitions (kept in line with Reports > Team Performance):
//   Sourced    = candidate added to a requirement (pipeline row) where the candidate's owner is the member
//   Submitted  = candidate moved to "Client Review Pending"
//   Interviews = interviews dated in the period for the member's candidates (not cancelled)
//   Revenue    = joined placements of the member's candidates: offered fixed CTC x client fee % (default 8.33%)
//                The sourcer (candidate owner) gets 100% of the credit.
const express = require('express');
const { query } = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
let callClaude = null, SMART_MODEL;
try { ({ callClaude, SMART_MODEL } = require('../lib/ai')); } catch (e) { /* AI optional */ }

const router = express.Router();

const CV_TARGET_PER_WEEK = 42;            // fixed for everyone
const DEFAULT_FEE_PERCENT = 8.33;
const PERIODS = [7, 30, 90];
const IST = "'Asia/Kolkata'";

const num = (v) => Number(v || 0);
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
const lakh = (n) => (!n ? '₹0' : n < 100000 ? inr(n) : '₹' + (n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.?0+$/, '') + 'L');

// Consecutive working days (Mon-Sat) with at least one CV sourced, ending today (or yesterday if today has none yet).
function streakFrom(days /* [{day:'YYYY-MM-DD', n}] oldest first */) {
  const byDay = Object.fromEntries(days.map(d => [String(d.day).slice(0, 10), num(d.n)]));
  const ist = new Date(Date.now() + 330 * 60000);
  let d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  const key = () => d.toISOString().slice(0, 10);
  const back = () => { d = new Date(d.getTime() - 86400000); };
  if (!byDay[key()]) back();                       // today not started yet: don't break the streak
  let streak = 0;
  for (let i = 0; i < 120; i++) {
    if (d.getUTCDay() === 0) { back(); continue; }  // Sundays don't count either way
    if (!byDay[key()]) break;
    streak++; back();
  }
  return streak;
}
const first = (name) => String(name || '').split(' ')[0];

// Current month and Indian financial-year quarter (Apr-Jun, Jul-Sep, Oct-Dec, Jan-Mar), in IST.
function periods(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60000);
  const y = ist.getUTCFullYear(), m = ist.getUTCMonth(); // 0-11
  const iso = (yy, mm, dd) => new Date(Date.UTC(yy, mm, dd)).toISOString().slice(0, 10);
  const qStartMonth = m >= 3 ? m - ((m - 3) % 3) : m - (m % 3); // Apr/Jul/Oct or Jan
  const qStart = new Date(Date.UTC(y, qStartMonth, 1));
  const qEnd = new Date(Date.UTC(y, qStartMonth + 3, 0));
  const fy = m >= 3 ? y : y - 1;
  const qNum = m >= 3 ? Math.floor((m - 3) / 3) + 1 : 4;
  const monthEnd = new Date(Date.UTC(y, m + 1, 0));
  const today = Date.UTC(y, m, ist.getUTCDate());
  return {
    month: { start: iso(y, m, 1), end: monthEnd.toISOString().slice(0, 10), label: ist.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      daysLeft: Math.round((monthEnd.getTime() - today) / 86400000) },
    quarter: { start: qStart.toISOString().slice(0, 10), end: qEnd.toISOString().slice(0, 10), label: `Q${qNum} FY${String(fy).slice(2)}-${String(fy + 1).slice(2)}`,
      daysLeft: Math.round((qEnd.getTime() - today) / 86400000) },
    fy: { start: iso(fy, 3, 1), end: iso(fy + 1, 2, 31), label: `FY${String(fy).slice(2)}-${String(fy + 1).slice(2)}`, year: fy },
    monthKey: iso(y, m, 1).slice(0, 7),
  };
}

// The 12 months of a financial year (Apr to Mar) as { key: 'YYYY-MM', label: 'Apr' }.
function fyMonths(fyYear) {
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(fyYear, 3 + i, 1));
    return { key: d.toISOString().slice(0, 7), label: d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }) };
  });
}

// Revenue month by month for this financial year, per member.
// Achieved = the figure a Super Admin entered for that month (member_monthly_revenue), otherwise the joinings recorded that month.
// Target  = the month's own target if one was entered, otherwise the member's current monthly target.
async function revenueBook(ids) {
  const P = periods();
  const months = fyMonths(P.fy.year);
  const [entered, joined, defaults] = await Promise.all([
    query(`SELECT member_id, to_char(month, 'YYYY-MM') AS m, achieved, target FROM member_monthly_revenue
       WHERE member_id = ANY($1::uuid[]) AND month BETWEEN $2 AND $3`, [ids, P.fy.start, P.fy.end])
      .catch(() => ({ rows: [] })),   // table not created yet: fall back to joinings
    query(`SELECT ca.owner_id AS member_id, to_char(pl.joining_date, 'YYYY-MM') AS m, SUM(pl.invoice_amount) AS amount, COUNT(*) AS n
       FROM placements pl JOIN candidates ca ON ca.id = pl.candidate_id
       WHERE ca.owner_id = ANY($1::uuid[]) AND pl.joining_date BETWEEN $2 AND $3 GROUP BY 1, 2`, [ids, P.fy.start, P.fy.end]),
    query('SELECT member_id, monthly_revenue_target FROM member_targets WHERE member_id = ANY($1::uuid[])', [ids]),
  ]);
  const idx = (rows) => { const o = {}; for (const r of rows) (o[r.member_id] = o[r.member_id] || {})[r.m] = r; return o; };
  const E = idx(entered.rows), J = idx(joined.rows);
  const D = Object.fromEntries(defaults.rows.map(r => [r.member_id, num(r.monthly_revenue_target)]));
  const qKeys = new Set(months.filter(mo => mo.key >= P.quarter.start.slice(0, 7) && mo.key <= P.quarter.end.slice(0, 7)).map(mo => mo.key));
  const out = {};
  for (const id of ids) {
    const rows = months.map(mo => {
      const e = E[id]?.[mo.key], j = J[id]?.[mo.key];
      const manual = e && e.achieved != null;
      return { ...mo, target: e && e.target != null ? num(e.target) : (D[id] || 0), achieved: manual ? num(e.achieved) : num(j?.amount),
        joins: num(j?.n), source: manual ? 'entered' : 'joinings', target_set: !!(e && e.target != null), current: mo.key === P.monthKey, future: mo.key > P.monthKey };
    });
    const sum = (list, k) => list.reduce((s, r) => s + r[k], 0);
    const cur = rows.find(r => r.current) || { target: D[id] || 0, achieved: 0, joins: 0 };
    const q = rows.filter(r => qKeys.has(r.key));
    const ytd = rows.filter(r => !r.future);
    out[id] = { months: rows, default_target: D[id] || 0,
      month: { target: cur.target, achieved: cur.achieved },
      quarter: { target: sum(q, 'target'), achieved: sum(q, 'achieved'), joins: sum(q, 'joins') },
      ytd: { target: sum(ytd, 'target'), achieved: sum(ytd, 'achieved') },
      year_target: sum(rows, 'target') };
  }
  return out;
}

// Who is being viewed: yourself, or anyone if you are a Super Admin.
async function resolveMember(req, res) {
  const wanted = req.query.member_id || req.body?.member_id || req.user.id;
  if (wanted !== req.user.id && req.user.role !== 'Super Admin') {
    res.status(403).json({ error: 'You can only view your own performance.' });
    return null;
  }
  const r = await query('SELECT id, name, role, email FROM team WHERE id = $1', [wanted]);
  if (!r.rows.length) { res.status(404).json({ error: 'Team member not found' }); return null; }
  return r.rows[0];
}

const SOURCED_JOIN = `FROM pipeline p JOIN candidates ca ON ca.id = p.candidate_id`;
const SINCE = `NOW() - make_interval(days => $2)`;
const REACHED_INTERVIEW = `(p.status IN ('Interview','Offered','Joined') OR EXISTS (
  SELECT 1 FROM candidate_status_history hh WHERE hh.candidate_id = p.candidate_id AND hh.job_id = p.job_id AND hh.new_status = 'Interview'))`;
const REACHED_CLIENT = `(p.status IN ('Client Review Pending','Interview','Offered','Joined') OR EXISTS (
  SELECT 1 FROM candidate_status_history hh WHERE hh.candidate_id = p.candidate_id AND hh.job_id = p.job_id AND hh.new_status = 'Client Review Pending'))`;

async function buildReport(member, days, { admin = false } = {}) {
  const id = member.id;
  const P = periods();

  const [funnel, series, board, myClients, teamClients, amRows, rev, revList, missing, potential, feeRef, activity] = await Promise.all([
    // Funnel for this member: of the CVs sourced in the period, how far each got (works even where history wasn't logged),
    // plus interviews actually held in the period.
    query(`SELECT COUNT(*) AS sourced,
        COUNT(*) FILTER (WHERE ${REACHED_CLIENT}) AS submitted,
        COUNT(*) FILTER (WHERE ${REACHED_INTERVIEW}) AS reached_interview,
        COUNT(*) FILTER (WHERE p.status IN ('Offered','Joined')) AS offers,
        COUNT(*) FILTER (WHERE p.status = 'Joined') AS joins,
        (SELECT COUNT(*) FROM interviews i JOIN candidates c2 ON c2.id = i.candidate_id
           WHERE c2.owner_id = $1 AND i.interview_date >= (${SINCE})::date AND i.interview_date <= CURRENT_DATE
           AND COALESCE(i.outcome,'') <> 'Cancelled') AS interviews
       ${SOURCED_JOIN} WHERE ca.owner_id = $1 AND p.created_at >= ${SINCE}`, [id, days]),

    // Sourcing by day (IST), for the chart
    query(`SELECT d::date AS day, COALESCE(x.n, 0) AS n
       FROM generate_series((NOW() AT TIME ZONE ${IST})::date - ($2 - 1), (NOW() AT TIME ZONE ${IST})::date, interval '1 day') d
       LEFT JOIN (SELECT (p.created_at AT TIME ZONE ${IST})::date AS day, COUNT(*) n ${SOURCED_JOIN}
                  WHERE ca.owner_id = $1 AND p.created_at >= ${SINCE} GROUP BY 1) x ON x.day = d::date
       ORDER BY 1`, [id, days]),

    // Team leaderboard (sourcing and interviews only; no revenue)
    query(`SELECT t.id, t.name,
        (SELECT COUNT(*) ${SOURCED_JOIN} WHERE ca.owner_id = t.id AND p.created_at >= ${SINCE}) AS sourced,
        (SELECT COUNT(*) FROM interviews i JOIN candidates ca ON ca.id = i.candidate_id
           WHERE ca.owner_id = t.id AND i.interview_date >= (${SINCE})::date AND i.interview_date <= CURRENT_DATE
           AND COALESCE(i.outcome,'') <> 'Cancelled') AS interviews
       FROM team t WHERE t.is_active AND (t.role <> 'Super Admin' OR t.id = $1)
       ORDER BY sourced DESC, t.name`, [id, days]),

    // This member's sourcing by client, and how many reached interview
    query(`SELECT c.id AS client_id, c.name AS client, COUNT(*) AS sourced, COUNT(*) FILTER (WHERE ${REACHED_INTERVIEW}) AS reached
       ${SOURCED_JOIN} JOIN jobs j ON j.id = p.job_id JOIN clients c ON c.id = j.client_id
       WHERE ca.owner_id = $1 AND p.created_at >= ${SINCE} GROUP BY c.id, c.name ORDER BY sourced DESC`, [id, days]),

    // Team-wide interview rate by client over the last 90 days, plus open roles
    query(`SELECT c.id AS client_id, c.name AS client, COUNT(*) AS sourced, COUNT(*) FILTER (WHERE ${REACHED_INTERVIEW}) AS reached,
         (SELECT COUNT(*) FROM jobs jj WHERE jj.client_id = c.id AND jj.status = 'Open') AS open_roles
       FROM pipeline p JOIN jobs j ON j.id = p.job_id JOIN clients c ON c.id = j.client_id
       WHERE p.created_at >= NOW() - interval '90 days' GROUP BY c.id, c.name`),

    // Requirements where this member is the AM: who worked them and what came out, in the period
    query(`SELECT c.name AS client, COUNT(DISTINCT j.id) AS open_roles,
         COUNT(DISTINCT ca.owner_id) FILTER (WHERE p.created_at >= ${SINCE}) AS contributors,
         COUNT(p.id) FILTER (WHERE p.created_at >= ${SINCE}) AS cvs,
         COUNT(p.id) FILTER (WHERE p.created_at >= ${SINCE} AND ${REACHED_CLIENT}) AS submitted,
         (SELECT COUNT(*) FROM interviews i JOIN jobs j2 ON j2.id = i.job_id
            WHERE j2.am_id = $1 AND j2.client_id = c.id AND j2.status IN ('Open','On Hold')
            AND i.interview_date >= (${SINCE})::date AND i.interview_date <= CURRENT_DATE AND COALESCE(i.outcome,'') <> 'Cancelled') AS interviews,
         ARRAY_REMOVE(ARRAY_AGG(DISTINCT t.name) FILTER (WHERE p.created_at >= ${SINCE}), NULL) AS contributor_names
       FROM jobs j JOIN clients c ON c.id = j.client_id
       LEFT JOIN pipeline p ON p.job_id = j.id
       LEFT JOIN candidates ca ON ca.id = p.candidate_id
       LEFT JOIN team t ON t.id = ca.owner_id
       WHERE j.am_id = $1 AND j.status IN ('Open','On Hold')
       GROUP BY c.id, c.name ORDER BY cvs DESC`, [id, days]),

    // Revenue month by month for this financial year (entered figures, else joinings), with targets
    revenueBook([id]),

    // Placements this quarter
    query(`SELECT pl.id, ca.name AS candidate, j.title, c.name AS client, pl.joining_date, pl.offered_ctc, pl.fee_percent, pl.invoice_amount
       FROM placements pl JOIN candidates ca ON ca.id = pl.candidate_id JOIN jobs j ON j.id = pl.job_id JOIN clients c ON c.id = pl.client_id
       WHERE ca.owner_id = $1 AND pl.joining_date BETWEEN $2 AND $3 ORDER BY pl.joining_date DESC`, [id, P.quarter.start, P.quarter.end]),

    // Joined candidates with no offer details yet (revenue can't be counted until these are filled in)
    query(`SELECT p.id AS pipeline_id, ca.name AS candidate, j.title, c.name AS client, p.updated_at AS joined_on,
         COALESCE(NULLIF(c.fee_percent, 0), ${DEFAULT_FEE_PERCENT}) AS fee_percent
       FROM pipeline p JOIN candidates ca ON ca.id = p.candidate_id JOIN jobs j ON j.id = p.job_id JOIN clients c ON c.id = j.client_id
       WHERE p.status = 'Joined' AND ca.owner_id = $1 AND NOT EXISTS (SELECT 1 FROM placements pl WHERE pl.pipeline_id = p.id)
       ORDER BY p.updated_at DESC`, [id]),

    // What's in the pipe right now
    query(`SELECT COUNT(*) FILTER (WHERE p.status = 'Offered') AS offered,
         COUNT(*) FILTER (WHERE p.status = 'Interview') AS interviewing,
         COUNT(*) FILTER (WHERE p.status = 'Client Review Pending') AS with_client,
         AVG(((NULLIF(j.ctc_min,0) + NULLIF(j.ctc_max,0)) / 2) * 100000 * COALESCE(NULLIF(c.fee_percent,0), ${DEFAULT_FEE_PERCENT}) / 100)
           FILTER (WHERE p.status IN ('Offered','Interview','Client Review Pending')) AS est_fee
       ${SOURCED_JOIN} JOIN jobs j ON j.id = p.job_id JOIN clients c ON c.id = j.client_id WHERE ca.owner_id = $1`, [id]),

    // Average fee per joining, from real placements (member first, then team)
    query(`SELECT AVG(pl.invoice_amount) FILTER (WHERE ca.owner_id = $1) AS mine, AVG(pl.invoice_amount) AS team
       FROM placements pl JOIN candidates ca ON ca.id = pl.candidate_id`, [id]),

    // Daily sourcing for the last 120 days (IST), for the streak
    query(`SELECT (p.created_at AT TIME ZONE ${IST})::date::text AS day, COUNT(*) AS n ${SOURCED_JOIN}
       WHERE ca.owner_id = $1 AND p.created_at >= NOW() - interval '120 days' GROUP BY 1 ORDER BY 1`, [id]),
  ]);

  const f = Object.fromEntries(Object.entries(funnel.rows[0]).map(([k, v]) => [k, num(v)]));
  const target = Math.round(CV_TARGET_PER_WEEK / 7 * days);
  const leaderboard = board.rows.map(r => ({ id: r.id, name: r.name, sourced: num(r.sourced), interviews: num(r.interviews), you: r.id === id }));
  const top = leaderboard[0];

  const teamRate = Object.fromEntries(teamClients.rows.map(r => [r.client_id, { rate: pct(num(r.reached), num(r.sourced)), sourced: num(r.sourced), open_roles: num(r.open_roles), client: r.client }]));
  const clients = myClients.rows.map(r => ({
    client: r.client, sourced: num(r.sourced), reached: num(r.reached), rate: pct(num(r.reached), num(r.sourced)),
    team_rate: teamRate[r.client_id]?.rate ?? null, share: pct(num(r.sourced), f.sourced),
  }));
  const allTeamSourced = teamClients.rows.reduce((s, r) => s + num(r.sourced), 0);
  const allTeamReached = teamClients.rows.reduce((s, r) => s + num(r.reached), 0);
  const teamAvgRate = pct(allTeamReached, allTeamSourced);

  const am = amRows.rows.map(r => ({
    client: r.client, open_roles: num(r.open_roles), contributors: num(r.contributors), cvs: num(r.cvs),
    submitted: num(r.submitted), interviews: num(r.interviews), contributor_names: r.contributor_names || [],
  }));

  const B = rev[id];
  const monthlyTarget = B.month.target, quarterlyTarget = B.quarter.target;
  const pot = potential.rows[0];
  const avgFee = num(feeRef.rows[0].mine) || num(feeRef.rows[0].team) || num(pot.est_fee) || 0;
  const revenue = {
    month: { ...P.month, target: monthlyTarget, achieved: B.month.achieved },
    quarter: { ...P.quarter, target: quarterlyTarget, achieved: B.quarter.achieved, joins: B.quarter.joins },
    fy: { ...P.fy, ytd_target: B.ytd.target, ytd_achieved: B.ytd.achieved, year_target: B.year_target, months: B.months },
    placements: revList.rows.map(r => ({ ...r, offered_ctc: num(r.offered_ctc), invoice_amount: num(r.invoice_amount), fee_percent: num(r.fee_percent) })),
    // Offer details for past joinings are entered by Super Admins only, so only they see this list.
    missing_details: admin ? missing.rows.map(r => ({ ...r, fee_percent: num(r.fee_percent) })) : [],
    pipeline: { offered: num(pot.offered), interviewing: num(pot.interviewing), with_client: num(pot.with_client) },
    avg_fee: Math.round(avgFee),
    avg_fee_source: num(feeRef.rows[0].mine) ? 'your past joinings' : num(feeRef.rows[0].team) ? "the team's past joinings" : avgFee ? 'budgets of roles you are working on' : null,
  };
  revenue.month.remaining = Math.max(0, monthlyTarget - revenue.month.achieved);
  revenue.quarter.remaining = Math.max(0, quarterlyTarget - revenue.quarter.achieved);
  revenue.joins_needed_month = avgFee ? Math.ceil(revenue.month.remaining / avgFee) : null;
  revenue.joins_needed_quarter = avgFee ? Math.ceil(revenue.quarter.remaining / avgFee) : null;
  revenue.offered_value = Math.round(revenue.pipeline.offered * avgFee);

  return {
    member, days, cv_target: target, cv_target_per_week: CV_TARGET_PER_WEEK,
    funnel: f, series: series.rows.map(r => ({ day: r.day, n: num(r.n) })),
    streak: streakFrom(activity.rows),
    best_day: Math.max(0, ...series.rows.map(r => num(r.n))),
    leaderboard, top, clients, team_avg_interview_rate: teamAvgRate,
    team_client_rates: Object.values(teamRate).filter(c => c.sourced >= 10).sort((a, b) => b.rate - a.rate),
    am, revenue,
    insights: insights({ member, days, target, f, top, leaderboard, clients, teamAvgRate, teamRate, am, revenue }),
  };
}

// Plain-language, upbeat observations computed from the numbers (no AI needed).
// tone: 'win' = something to celebrate, 'boost' = a level-up move, 'info' = good to know.
function insights({ member, days, target, f, top, leaderboard, clients, teamAvgRate, teamRate, am, revenue }) {
  const out = [];
  const period = days === 7 ? 'this week' : `the last ${days} days`;
  const s = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  // 1. Target
  const tp = pct(f.sourced, target);
  if (tp >= 100) out.push({ tone: 'win', text: `Target smashed 🎯 ${f.sourced} CVs against a ${target} target ${period} (${tp}%). Absolute legend.` });
  else if (f.sourced > 0) out.push({ tone: tp >= 70 ? 'win' : 'boost', text: `${f.sourced}/${target} CVs ${period} (${tp}%). Just ${target - f.sourced} more and the target is yours 💪` });
  else out.push({ tone: 'boost', text: `Fresh start ✨ ${target} CVs is the target for ${period}. Kick off with the roles where interviews convert best (see below).` });

  // 2. Best performer
  if (top && top.sourced > 0) {
    if (top.id === member.id) {
      const second = leaderboard[1];
      out.push({ tone: 'win', text: `You're #1 on the leaderboard 👑 ${f.sourced} CVs${second ? `, ahead of ${second.name} (${second.sourced})` : ''}. Keep the crown.` });
    } else {
      const gap = pct(top.sourced - f.sourced, top.sourced);
      out.push({ tone: 'boost', text: `${top.name} is leading with ${top.sourced} CVs. You're at ${f.sourced}, ${gap}% behind. ${s(top.sourced - f.sourced, 'more CV')} and you're level 🚀` });
    }
  }

  // 3. Sourcing to interview
  if (f.sourced > 0) {
    const reached = f.reached_interview ?? clients.reduce((t, c) => t + c.reached, 0);
    const rate = pct(reached, f.sourced);
    out.push(rate >= teamAvgRate
      ? { tone: 'win', text: `Quality on point ✅ ${rate}% of your CVs reached interview (team average ${teamAvgRate}%). ${f.submitted ?? 0} reached the client and ${s(f.interviews, 'interview')} happened ${period}.` }
      : { tone: 'boost', text: `${f.submitted ?? 0} of your ${f.sourced} CVs reached the client and ${reached} reached interview (${rate}%, team average ${teamAvgRate}%). Sharper screening on must-haves = more interviews 🎯` });
  }

  // 4. Client concentration vs conversion
  const big = clients.find(c => c.share >= 50 && c.sourced >= 3);
  if (big) {
    const better = Object.values(teamRate).filter(c => c.client !== big.client && c.sourced >= 10 && c.open_roles > 0 && c.rate > (big.team_rate ?? big.rate))
      .sort((a, b) => b.rate - a.rate)[0];
    out.push(better
      ? { tone: 'boost', text: `Pro move 💡 ${big.share}% of your CVs went to ${big.client} (${big.team_rate ?? big.rate}% reach interview). ${better.client} converts at ${better.rate}% with ${s(better.open_roles, 'open role')}. Worth a shot.` }
      : { tone: 'info', text: `${big.client} is your main focus (${big.share}% of your CVs), with ${big.team_rate ?? big.rate}% of the team's CVs reaching interview there.` });
  }

  // 5. Account manager view
  for (const a of am.slice(0, 3)) {
    const base = `Your ${a.client} desk: ${s(a.contributors, 'teammate')} worked your ${s(a.open_roles, 'open role')} ${period}, with ${a.cvs} CVs, ${a.submitted} submitted, ${s(a.interviews, 'interview')}.`;
    if (a.contributors <= 2) out.push({ tone: 'boost', text: `${base} Rally more recruiters onto it 📣` });
    else if (a.cvs >= 10 && a.interviews <= 2) out.push({ tone: 'boost', text: `${base} Quick JD and screening sync with the client could unlock more interviews 🔓` });
    else out.push({ tone: 'win', text: `${base} Nice team effort 🙌` });
  }

  // 6. Revenue
  const m = revenue.month;
  if (m.target > 0) {
    if (m.achieved >= m.target) out.push({ tone: 'win', text: `Money moves 💸 ${lakh(m.achieved)} of your ${lakh(m.target)} target for ${m.label}. Target done!` });
    else out.push({ tone: 'info', text: `${m.label}: ${lakh(m.achieved)} of ${lakh(m.target)} (${pct(m.achieved, m.target)}%).` +
      (revenue.joins_needed_month ? ` ${lakh(m.remaining)} to go, about ${s(revenue.joins_needed_month, 'joining')} at ${lakh(revenue.avg_fee)} each 💸` : '') });
  } else {
    out.push({ tone: 'info', text: 'No revenue target set yet. A Super Admin can set it on this page.' });
  }
  const fy = revenue.fy;
  if (fy && fy.ytd_target > 0) {
    const yp = pct(fy.ytd_achieved, fy.ytd_target);
    const best = fy.months.filter(mo => !mo.future && mo.achieved > 0).sort((a, b) => b.achieved - a.achieved)[0];
    out.push({ tone: yp >= 100 ? 'win' : yp >= 60 ? 'info' : 'boost',
      text: `${fy.label} so far: ${lakh(fy.ytd_achieved)} of ${lakh(fy.ytd_target)} (${yp}%).` +
        (best ? ` Best month: ${best.label} at ${lakh(best.achieved)}${best.achieved >= best.target && best.target ? ' 🔥' : ''}.` : '') +
        (yp >= 100 ? ' Ahead of the year. Legend 🏆' : '') });
  }
  if (revenue.missing_details.length) {
    const n = revenue.missing_details.length;
    out.push({ tone: 'info', text: `${s(n, 'joining')} ${n === 1 ? "isn't" : "aren't"} counted in revenue yet. Add the offered CTC below (Super Admin only).` });
  }
  return out;
}

const PERIOD = (v) => (PERIODS.includes(parseInt(v)) ? parseInt(v) : 7);

// GET /api/performance?days=7&member_id=
router.get('/', authenticate, async (req, res) => {
  try {
    const member = await resolveMember(req, res); if (!member) return;
    res.json(await buildReport(member, PERIOD(req.query.days), { admin: req.user.role === 'Super Admin' }));
  } catch (err) { console.error('Performance error:', err); res.status(500).json({ error: 'Server error' }); }
});

// POST /api/performance/strategies { days, member_id? } — AI suggestions based on the same numbers
router.post('/strategies', authenticate, async (req, res) => {
  try {
    const member = await resolveMember(req, res); if (!member) return;
    if (!callClaude) return res.status(503).json({ error: 'AI is not set up on the server.' });
    const r = await buildReport(member, PERIOD(req.body?.days), { admin: req.user.role === 'Super Admin' });
    const facts = {
      name: member.name, period_days: r.days, cv_target: r.cv_target, funnel: r.funnel,
      top_performer: r.top && { name: r.top.name, sourced: r.top.sourced },
      by_client: r.clients, team_interview_rate_90d: r.team_avg_interview_rate,
      best_converting_clients_with_open_roles: r.team_client_rates.filter(c => c.open_roles > 0).slice(0, 5),
      as_account_manager: r.am,
      revenue: { month: r.revenue.month, quarter: r.revenue.quarter, avg_fee: r.revenue.avg_fee,
        year_so_far: { target: r.revenue.fy.ytd_target, achieved: r.revenue.fy.ytd_achieved, by_month: r.revenue.fy.months.filter(mo => !mo.future).map(mo => ({ month: mo.label, target: mo.target, achieved: mo.achieved })) },
        pipeline_now: r.revenue.pipeline, missing_offer_details: r.revenue.missing_details.length },
    };
    const out = await callClaude(`You are a recruitment team coach at an Indian staffing firm. Fee is 8.33% of a joiner's offered fixed CTC.
Using ONLY these facts about ${member.name}, write 4 to 6 specific, practical strategies to close the gap to the CV target and revenue target.
Name the clients, numbers and stages involved. No generic advice. Each strategy is one or two sentences.
Facts: ${JSON.stringify(facts)}
Return ONLY JSON: {"strategies":[{"title":"short title","detail":"one or two sentences"}]}`, { model: SMART_MODEL, maxTokens: 1200 });
    const strategies = out && typeof out === 'object' && Array.isArray(out.strategies) ? out.strategies : null;
    if (!strategies) return res.status(502).json({ error: 'Could not generate strategies. Try again.' });
    res.json({ strategies });
  } catch (err) { console.error('Strategies error:', err); res.status(500).json({ error: 'Server error' }); }
});

// GET /api/performance/team?days=7 — Super Admin overview of everyone
router.get('/team', authenticate, authorize('Super Admin'), async (req, res) => {
  try {
    const days = PERIOD(req.query.days);
    const P = periods();
    const r = await query(`SELECT t.id, t.name, t.role,
        (SELECT COUNT(*) ${SOURCED_JOIN} WHERE ca.owner_id = t.id AND p.created_at >= NOW() - make_interval(days => $1)) AS sourced,
        (SELECT COUNT(*) FROM interviews i JOIN candidates ca ON ca.id = i.candidate_id WHERE ca.owner_id = t.id
           AND i.interview_date >= (NOW() - make_interval(days => $1))::date AND i.interview_date <= CURRENT_DATE AND COALESCE(i.outcome,'') <> 'Cancelled') AS interviews,
        COALESCE(mt.monthly_revenue_target, 0) AS monthly_target,
        (SELECT COUNT(*) FROM pipeline p JOIN candidates ca ON ca.id = p.candidate_id WHERE ca.owner_id = t.id AND p.status = 'Joined'
           AND NOT EXISTS (SELECT 1 FROM placements pl WHERE pl.pipeline_id = p.id)) AS missing_details
       FROM team t LEFT JOIN member_targets mt ON mt.member_id = t.id
       WHERE t.is_active ORDER BY t.role DESC, t.name`, [days]);
    const book = await revenueBook(r.rows.map(x => x.id));
    res.json({ days, cv_target: Math.round(CV_TARGET_PER_WEEK / 7 * days), month: P.month, quarter: P.quarter, fy: P.fy,
      team: r.rows.map(x => { const b = book[x.id]; return { ...x, sourced: num(x.sourced), interviews: num(x.interviews), monthly_target: num(x.monthly_target),
        month_target: b.month.target, month_achieved: b.month.achieved, quarter_target: b.quarter.target, quarter_achieved: b.quarter.achieved,
        ytd_target: b.ytd.target, ytd_achieved: b.ytd.achieved, missing_details: num(x.missing_details) }; }) });
  } catch (err) { console.error('Team performance error:', err); res.status(500).json({ error: 'Server error' }); }
});

// PUT /api/performance/target/:memberId { monthly_revenue_target } — Super Admin only (rupees)
router.put('/target/:memberId', authenticate, authorize('Super Admin'), async (req, res) => {
  try {
    const v = Number(req.body?.monthly_revenue_target);
    if (!Number.isFinite(v) || v < 0 || v > 1e9) return res.status(400).json({ error: 'Enter a monthly target in rupees.' });
    await query(`INSERT INTO member_targets (member_id, monthly_revenue_target, updated_by, updated_at) VALUES ($1, $2, $3, NOW())
      ON CONFLICT (member_id) DO UPDATE SET monthly_revenue_target = EXCLUDED.monthly_revenue_target, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [req.params.memberId, Math.round(v), req.user.id]);
    await query('INSERT INTO activity_log (user_id, action, entity_type, entity_id, details) VALUES ($1,$2,$3,$4,$5)',
      [req.user.id, 'SET_TARGET', 'team', req.params.memberId, JSON.stringify({ monthly_revenue_target: Math.round(v) })]);
    res.json({ ok: true });
  } catch (err) { console.error('Set target error:', err); res.status(500).json({ error: 'Server error' }); }
});

// POST /api/performance/placements { pipeline_id, offered_ctc_lpa, joining_date }
// Records a joining's offer so it counts as revenue. Super Admin only.
router.post('/placements', authenticate, authorize('Super Admin'), async (req, res) => {
  try {
    const { pipeline_id, offered_ctc_lpa, joining_date } = req.body || {};
    const ctc = Number(offered_ctc_lpa);
    if (!pipeline_id || !Number.isFinite(ctc) || ctc <= 0 || ctc > 1000) return res.status(400).json({ error: 'Enter the offered fixed CTC in lakhs (e.g. 18.5).' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(joining_date || '')) return res.status(400).json({ error: 'Enter the joining date.' });
    const pr = await query(`SELECT p.id, p.candidate_id, p.job_id, p.status, j.client_id, j.am_id, ca.owner_id,
        COALESCE(NULLIF(c.fee_percent, 0), ${DEFAULT_FEE_PERCENT}) AS fee_percent
       FROM pipeline p JOIN jobs j ON j.id = p.job_id JOIN clients c ON c.id = j.client_id JOIN candidates ca ON ca.id = p.candidate_id
       WHERE p.id = $1`, [pipeline_id]);
    const p = pr.rows[0];
    if (!p) return res.status(404).json({ error: 'Not found' });
    if (p.status !== 'Joined') return res.status(400).json({ error: 'This candidate is not marked as Joined.' });
    const fee = num(p.fee_percent);
    const invoice = Math.round(ctc * 100000 * fee / 100);
    await query(`INSERT INTO placements (pipeline_id, candidate_id, job_id, client_id, joining_date, offered_ctc, fee_percent, invoice_amount, payment_status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Pending')
      ON CONFLICT (pipeline_id) DO UPDATE SET joining_date = EXCLUDED.joining_date, offered_ctc = EXCLUDED.offered_ctc,
        fee_percent = EXCLUDED.fee_percent, invoice_amount = EXCLUDED.invoice_amount`,
      [p.id, p.candidate_id, p.job_id, p.client_id, joining_date, ctc, fee, invoice]);
    await query('INSERT INTO activity_log (user_id, action, entity_type, entity_id, details) VALUES ($1,$2,$3,$4,$5)',
      [req.user.id, 'PLACEMENT', 'pipeline', p.id, JSON.stringify({ offered_ctc_lpa: ctc, joining_date, fee_percent: fee, invoice_amount: invoice })]);
    res.json({ ok: true, invoice_amount: invoice, fee_percent: fee });
  } catch (err) { console.error('Placement error:', err); res.status(500).json({ error: 'Server error' }); }
});

// GET /api/performance/missing — Super Admin: every joined candidate without offer details
router.get('/missing', authenticate, authorize('Super Admin'), async (req, res) => {
  try {
    const r = await query(`SELECT p.id AS pipeline_id, ca.name AS candidate, j.title, c.name AS client, t.name AS owner, p.updated_at AS joined_on,
         COALESCE(NULLIF(c.fee_percent, 0), ${DEFAULT_FEE_PERCENT}) AS fee_percent
       FROM pipeline p JOIN candidates ca ON ca.id = p.candidate_id JOIN jobs j ON j.id = p.job_id JOIN clients c ON c.id = j.client_id
       LEFT JOIN team t ON t.id = ca.owner_id
       WHERE p.status = 'Joined' AND NOT EXISTS (SELECT 1 FROM placements pl WHERE pl.pipeline_id = p.id)
       ORDER BY p.updated_at DESC`);
    res.json({ missing: r.rows.map(x => ({ ...x, fee_percent: num(x.fee_percent) })) });
  } catch (err) { console.error('Missing placements error:', err); res.status(500).json({ error: 'Server error' }); }
});

// GET /api/performance/monthly — Super Admin: everyone's revenue month by month for this financial year
router.get('/monthly', authenticate, authorize('Super Admin'), async (req, res) => {
  try {
    const P = periods();
    const t = await query(`SELECT id, name FROM team WHERE is_active ORDER BY name`);   // everyone, so Super Admins' revenue is counted too
    const book = await revenueBook(t.rows.map(x => x.id));
    res.json({ fy: P.fy, month_key: P.monthKey, months: fyMonths(P.fy.year),
      members: t.rows.map(x => ({ id: x.id, name: x.name, default_target: book[x.id].default_target, months: book[x.id].months,
        ytd_target: book[x.id].ytd.target, ytd_achieved: book[x.id].ytd.achieved })) });
  } catch (err) { console.error('Monthly revenue error:', err); res.status(500).json({ error: 'Server error' }); }
});

// PUT /api/performance/monthly/:memberId/:month { achieved?, target? } — Super Admin. Rupees; null or '' clears the value.
router.put('/monthly/:memberId/:month', authenticate, authorize('Super Admin'), async (req, res) => {
  try {
    const { memberId, month } = req.params;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({ error: 'Month must look like 2026-11.' });
    const clean = (v) => (v === null || v === '' ? null : Number(v));
    const sets = {};
    for (const k of ['achieved', 'target']) {
      if (!(k in (req.body || {}))) continue;
      const v = clean(req.body[k]);
      if (v !== null && (!Number.isFinite(v) || v < 0 || v > 1e9)) return res.status(400).json({ error: `Enter ${k} in rupees.` });
      sets[k] = v === null ? null : Math.round(v * 100) / 100;
    }
    if (!Object.keys(sets).length) return res.status(400).json({ error: 'Nothing to update' });
    const cols = Object.keys(sets);
    await query(`INSERT INTO member_monthly_revenue (member_id, month, ${cols.join(', ')}, updated_by, updated_at)
       VALUES ($1, ($2 || '-01')::date, ${cols.map((_, i) => `$${i + 4}`).join(', ')}, $3, NOW())
       ON CONFLICT (member_id, month) DO UPDATE SET ${cols.map(c => `${c} = EXCLUDED.${c}`).join(', ')}, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [memberId, month, req.user.id, ...cols.map(c => sets[c])]);
    await query(`DELETE FROM member_monthly_revenue WHERE member_id = $1 AND month = ($2 || '-01')::date AND achieved IS NULL AND target IS NULL`, [memberId, month]);
    await query('INSERT INTO activity_log (user_id, action, entity_type, entity_id, details) VALUES ($1,$2,$3,$4,$5)',
      [req.user.id, 'SET_MONTHLY_REVENUE', 'team', memberId, JSON.stringify({ month, ...sets })]);
    res.json({ ok: true });
  } catch (err) { console.error('Set monthly revenue error:', err); res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;
module.exports._test = { periods, insights, buildReport, fyMonths, revenueBook };

'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getToken } from '@/lib/api';
import { Sparkles, RefreshCw, Lock } from 'lucide-react';
import clsx from 'clsx';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}`, ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

const lakh = (n: number) => {
  if (!n) return '₹0';
  if (n >= 100000) return `₹${(n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.?0+$/, '')}L`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
};
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const shortDay = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const firstName = (n?: string) => String(n || '').split(' ')[0];

// Original one-liners. One per day, different for each person.
const QUOTES = [
  'Every "no" is one CV closer to a "joined".',
  'Main character energy only. Today is your episode.',
  'Small daily wins beat one big Monday panic.',
  'You don\'t find talent by waiting. Go get it.',
  'Consistency is the cheat code.',
  'The best recruiters are just people who made one more call.',
  'Somewhere out there, your next joiner is waiting for your message.',
  'Hustle quietly. Let the offer letters make the noise.',
  'You\'re not behind. You\'re building momentum.',
  'One great CV can change someone\'s whole life. Including yours.',
  'Progress, not perfection. Ship the shortlist.',
  'Calls made today are interviews booked tomorrow.',
  'Be the reason someone gets their dream job.',
  'Discipline is choosing what you want most over what you want now.',
  'Stay curious. Ask the candidate one more question.',
  'Your pipeline is your paycheck. Feed it daily.',
  'Bad day? Good. Comebacks start here.',
  'Talent is everywhere. Great recruiters know where to look.',
  'Do it scared. Do it tired. Just do it today.',
  'Goals don\'t care about vibes. Show up anyway.',
  'You miss every candidate you don\'t call.',
  'Energy is contagious. Bring the good kind.',
  'Today\'s effort is next month\'s revenue.',
  'Win the morning, win the day.',
  'Proof of work beats proof of talk.',
  'The leaderboard remembers who showed up.',
  'Make it so good the client asks for more CVs.',
  'Level up quietly. Celebrate loudly.',
  'Be so consistent they can\'t ignore you.',
  'Plot twist: this is your best week yet.',
];
function quoteFor(seed: string) {
  const day = Math.floor((Date.now() + 330 * 60000) / 86400000);
  let h = 0; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return QUOTES[(day + h) % QUOTES.length];
}
function greeting() {
  const h = new Date(Date.now() + 330 * 60000).getUTCHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function Card({ title, emoji, children, right, className }: { title: string; emoji?: string; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <section className={clsx('min-w-0 bg-white rounded-2xl border border-gray-100 shadow-sm p-5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="flex items-center gap-2 text-base font-bold text-gray-900">{emoji && <span aria-hidden>{emoji}</span>}{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Bar({ value, max, tone = 'brand' }: { value: number; max: number; tone?: 'brand' | 'good' | 'warm' }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-3 rounded-full bg-gray-100 overflow-hidden">
      <div className={clsx('h-full rounded-full transition-all duration-700',
        tone === 'good' ? 'bg-gradient-to-r from-emerald-400 to-teal-500' : tone === 'warm' ? 'bg-gradient-to-r from-amber-400 to-orange-500' : 'bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500')}
        style={{ width: `${w}%` }} />
    </div>
  );
}

function Ring({ value, max }: { value: number; max: number }) {
  const p = max > 0 ? Math.min(1, value / max) : 0;
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className="relative w-36 h-36 shrink-0">
      <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="white" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - p)} className="transition-all duration-1000" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="text-3xl font-extrabold tabular-nums leading-none">{pct(value, max)}%</span>
        <span className="mt-1 text-xs text-white/80 tabular-nums">{value}/{max} CVs</span>
      </div>
    </div>
  );
}

function Badge({ emoji, label }: { emoji: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white ring-1 ring-white/25">
      <span aria-hidden>{emoji}</span>{label}
    </span>
  );
}

function MissingDetails({ rows, onSaved, showOwner }: { rows: any[]; onSaved: () => void; showOwner?: boolean }) {
  const [vals, setVals] = useState<Record<string, { ctc: string; date: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  if (!rows.length) return null;
  const save = async (r: any) => {
    const v = vals[r.pipeline_id] || { ctc: '', date: '' };
    setBusy(r.pipeline_id); setErr(e => ({ ...e, [r.pipeline_id]: '' }));
    try {
      await call('/api/performance/placements', { method: 'POST', body: JSON.stringify({ pipeline_id: r.pipeline_id, offered_ctc_lpa: v.ctc, joining_date: v.date }) });
      onSaved();
    } catch (e: any) { setErr(x => ({ ...x, [r.pipeline_id]: e.message })); }
    finally { setBusy(null); }
  };
  return (
    <div className="mt-5 rounded-xl bg-amber-50 border border-amber-100 p-4">
      <p className="text-sm font-bold text-gray-900">🏆 Claim your joinings</p>
      <p className="text-xs text-gray-600 mt-0.5">Add the offered fixed CTC and joining date so these count towards revenue. Fee = CTC × client fee %.</p>
      <div className="mt-3 space-y-2">
        {rows.map(r => {
          const v = vals[r.pipeline_id] || { ctc: '', date: '' };
          const fee = parseFloat(v.ctc) > 0 ? parseFloat(v.ctc) * 100000 * r.fee_percent / 100 : 0;
          return (
            <div key={r.pipeline_id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white border border-amber-100 px-3 py-2">
              <div className="min-w-[180px] flex-1">
                <p className="text-sm font-semibold text-gray-900">{r.candidate}</p>
                <p className="text-xs text-gray-500">{r.title}, {r.client}{showOwner && r.owner ? ` · ${r.owner}` : ''}</p>
              </div>
              <label className="text-xs text-gray-500">CTC
                <input type="number" step="0.01" min="0" value={v.ctc} placeholder="LPA" aria-label="Offered fixed CTC in lakhs"
                  onChange={e => setVals(s => ({ ...s, [r.pipeline_id]: { ...v, ctc: e.target.value } }))}
                  className="ml-2 w-20 px-2 py-1 border border-gray-200 rounded-lg text-sm" />
              </label>
              <label className="text-xs text-gray-500">Joined
                <input type="date" value={v.date} aria-label="Joining date"
                  onChange={e => setVals(s => ({ ...s, [r.pipeline_id]: { ...v, date: e.target.value } }))}
                  className="ml-2 px-2 py-1 border border-gray-200 rounded-lg text-sm" />
              </label>
              <span className="text-xs text-gray-500 w-28">{fee ? `Fee ${lakh(fee)} (${r.fee_percent}%)` : `${r.fee_percent}% fee`}</span>
              <button onClick={() => save(r)} disabled={busy === r.pipeline_id || !v.ctc || !v.date}
                className="px-3 py-1.5 bg-gradient-to-r from-indigo-600 to-fuchsia-600 disabled:opacity-40 text-white rounded-lg text-xs font-semibold">
                {busy === r.pipeline_id ? 'Saving…' : 'Claim'}
              </button>
              {err[r.pipeline_id] && <p className="w-full text-xs text-red-600">{err[r.pipeline_id]}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TeamAdmin({ days, onOpen }: { days: number; onOpen: (id: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [missing, setMissing] = useState<any[]>([]);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      const [t, m] = await Promise.all([call(`/api/performance/team?days=${days}`), call('/api/performance/missing')]);
      setData(t); setMissing(m.missing);
      setTargets(Object.fromEntries(t.team.map((x: any) => [x.id, x.monthly_target ? String(Math.round(x.monthly_target / 1000) / 100) : ''])));
    } catch (e: any) { setErr(e.message); }
  }, [days]);
  useEffect(() => { load(); }, [load]);

  const saveTarget = async (id: string) => {
    const lakhs = parseFloat(targets[id] || '0');
    try {
      await call(`/api/performance/target/${id}`, { method: 'PUT', body: JSON.stringify({ monthly_revenue_target: Math.round((lakhs || 0) * 100000) }) });
      setSaved(id); setTimeout(() => setSaved(null), 1500); load();
    } catch (e: any) { setErr(e.message); }
  };

  if (err) return <p className="text-sm text-red-600">{err}</p>;
  if (!data) return <p className="text-sm text-gray-400">Loading team…</p>;
  return (
    <>
    <Card title="Team overview" emoji="🛠️" right={<span className="inline-flex items-center gap-1 text-xs text-gray-400"><Lock className="w-3 h-3" />Super Admin only</span>}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[820px]">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
              <th className="py-2 pr-3 font-medium">Member</th>
              <th className="py-2 pr-3 font-medium">CVs ({days}d) / {data.cv_target}</th>
              <th className="py-2 pr-3 font-medium">Interviews</th>
              <th className="py-2 pr-3 font-medium">Monthly target (₹ lakh)</th>
              <th className="py-2 pr-3 font-medium">{data.month.label}</th>
              <th className="py-2 pr-3 font-medium">{data.quarter.label}</th>
              <th className="py-2 pr-3 font-medium">{data.fy?.label} so far</th>
              <th className="py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {data.team.map((m: any) => (
              <tr key={m.id} className="border-b border-gray-50">
                <td className="py-2 pr-3"><p className="font-medium text-gray-900">{m.name}</p><p className="text-xs text-gray-400">{m.role}</p></td>
                <td className="py-2 pr-3 w-44"><div className="flex items-center gap-2"><span className="tabular-nums w-8">{m.sourced}</span><div className="flex-1"><Bar value={m.sourced} max={data.cv_target} tone={m.sourced >= data.cv_target ? 'good' : 'brand'} /></div></div></td>
                <td className="py-2 pr-3 tabular-nums">{m.interviews}</td>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-1.5">
                    <input type="number" step="0.1" min="0" value={targets[m.id] ?? ''} onChange={e => setTargets(t => ({ ...t, [m.id]: e.target.value }))}
                      className="w-20 px-2 py-1 border border-gray-200 rounded-lg text-sm" aria-label={`Monthly target for ${m.name} in lakhs`} placeholder="e.g. 3.5" />
                    <button onClick={() => saveTarget(m.id)} className="text-xs font-semibold text-indigo-600 hover:underline">{saved === m.id ? 'Saved ✓' : 'Save'}</button>
                  </div>
                </td>
                <td className="py-2 pr-3 tabular-nums">{lakh(m.month_achieved)}{m.month_target ? <span className="text-gray-400"> / {lakh(m.month_target)}</span> : ''}</td>
                <td className="py-2 pr-3 tabular-nums">{lakh(m.quarter_achieved)}{m.quarter_target ? <span className="text-gray-400"> / {lakh(m.quarter_target)}</span> : ''}
                  {m.missing_details > 0 && <span className="ml-2 text-xs text-amber-700">{m.missing_details} to claim</span>}</td>
                <td className="py-2 pr-3 tabular-nums whitespace-nowrap">{lakh(m.ytd_achieved)}{m.ytd_target ? <span className="text-gray-400"> / {lakh(m.ytd_target)}</span> : ''}</td>
                <td className="py-2 text-right"><button onClick={() => onOpen(m.id)} className="text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap">Open page</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <MissingDetails rows={missing} onSaved={load} showOwner />
    </Card>
    <MonthlyGrid onSaved={load} />
    </>
  );
}

function FyJourney({ fy }: { fy: any }) {
  if (!fy || !fy.months) return null;
  const max = Math.max(1, ...fy.months.map((m: any) => Math.max(m.target, m.achieved)));
  const yp = pct(fy.ytd_achieved, fy.ytd_target);
  const hits = fy.months.filter((m: any) => !m.future && m.target > 0 && m.achieved >= m.target).length;
  return (
    <div className="mt-5 rounded-2xl border border-gray-100 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-gray-500">🗓️ {fy.label} so far (April to now)</p>
          <p className="mt-1 text-2xl font-extrabold text-gray-900 tabular-nums">{lakh(fy.ytd_achieved)}<span className="text-sm font-medium text-gray-400"> / {lakh(fy.ytd_target)}</span></p>
        </div>
        <div className="text-right">
          <p className={clsx('text-2xl font-extrabold tabular-nums', yp >= 100 ? 'text-emerald-600' : 'text-violet-700')}>{fy.ytd_target ? `${yp}%` : ''}</p>
          {hits > 0 && <p className="text-xs text-gray-500">{hits} month{hits === 1 ? '' : 's'} on target 🔥</p>}
        </div>
      </div>
      <div className="mt-2"><Bar value={fy.ytd_achieved} max={fy.ytd_target} tone={yp >= 100 ? 'good' : 'brand'} /></div>
      <div className="mt-5 flex items-stretch gap-1 sm:gap-1.5 h-36" aria-label="Revenue by month">
        {fy.months.map((m: any) => {
          const hit = m.target > 0 && m.achieved >= m.target;
          const h = m.future ? 0 : (m.achieved / max) * 100;
          return (
            <div key={m.key} className="flex-1 min-w-0 flex flex-col" title={`${m.label}: ${lakh(m.achieved)} of ${lakh(m.target)}`}>
              <div className="relative flex-1">
                {m.target > 0 && <div className="absolute inset-x-0 border-t-2 border-dashed border-amber-300" style={{ bottom: `${(m.target / max) * 100}%` }} />}
                {!m.future && m.achieved > 0 && <span className="absolute inset-x-0 text-center text-[9px] font-semibold text-gray-600 tabular-nums" style={{ bottom: `calc(${h}% + 2px)` }}>{(m.achieved / 100000).toFixed(1)}</span>}
                <div className={clsx('absolute bottom-0 inset-x-0 rounded-t-md',
                  m.future ? 'bg-gray-50' : hit ? 'bg-gradient-to-t from-emerald-400 to-teal-300' : m.achieved ? 'bg-gradient-to-t from-indigo-500 to-fuchsia-400' : 'bg-gray-100')}
                  style={{ height: `${Math.max(2, h)}%` }} />
              </div>
              <span className={clsx('mt-1 text-center text-[10px]', m.current ? 'font-bold text-violet-700' : 'text-gray-400')}>{m.label}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-gray-400">Bars show revenue each month in ₹ lakh. The dashed line is that month&apos;s target. Green means target hit.</p>
    </div>
  );
}

function MonthlyGrid({ onSaved }: { onSaved: () => void }) {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setData(await call('/api/performance/monthly')); } catch (e: any) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  if (err) return <p className="text-sm text-red-600">{err}</p>;
  if (!data) return null;
  const months = data.months.filter((mo: any) => mo.key <= data.month_key);
  const save = async (memberId: string, key: string, field: 'achieved' | 'target') => {
    const k = `${memberId}|${key}|${field}`;
    if (edit[k] === undefined) return;
    setSaving(k); setErr('');
    try {
      await call(`/api/performance/monthly/${memberId}/${key}`, { method: 'PUT', body: JSON.stringify({ [field]: edit[k] === '' ? null : Number(edit[k]) }) });
      setEdit(e => { const n = { ...e }; delete n[k]; return n; });
      await load(); onSaved();
    } catch (e: any) { setErr(e.message); }
    finally { setSaving(null); }
  };
  const input = (memberId: string, key: string, field: 'achieved' | 'target', current: string, placeholder: string, small?: boolean) => {
    const k = `${memberId}|${key}|${field}`;
    return (
      <input type="number" min="0" step="1" inputMode="decimal" value={edit[k] ?? current} placeholder={placeholder}
        aria-label={`${field === 'achieved' ? 'Achieved' : 'Target'} for ${key}`}
        onChange={e => setEdit(s => ({ ...s, [k]: e.target.value }))} onBlur={() => save(memberId, key, field)}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        className={clsx('w-24 px-1.5 py-1 border rounded-md tabular-nums', small ? 'text-[11px] text-gray-500 border-dashed border-gray-200' : 'text-xs border-gray-200',
          saving === k && 'opacity-50')} />
    );
  };
  return (
    <Card title={`Monthly revenue: ${data.fy.label}`} emoji="📒" right={<span className="inline-flex items-center gap-1 text-xs text-gray-400"><Lock className="w-3 h-3" />Super Admin only</span>}>
      <p className="mb-3 text-xs text-gray-500">Top box: revenue achieved that month (₹). Dashed box: that month&apos;s target (empty = their current monthly target). Saves when you leave the box. An entered figure replaces joinings for that month.</p>
      <div className="overflow-x-auto">
        <table className="text-sm min-w-max">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
              <th className="py-2 pr-3 font-medium sticky left-0 bg-white">Member</th>
              {months.map((mo: any) => <th key={mo.key} className="py-2 pr-2 font-medium">{mo.label}</th>)}
              <th className="py-2 pl-2 font-medium">{data.fy.label} so far</th>
            </tr>
          </thead>
          <tbody>
            {data.members.map((m: any) => (
              <tr key={m.id} className="border-b border-gray-50 align-top">
                <td className="py-2 pr-3 font-medium text-gray-900 whitespace-nowrap sticky left-0 bg-white">{m.name}</td>
                {months.map((mo: any) => {
                  const c = m.months.find((x: any) => x.key === mo.key) || {};
                  return (
                    <td key={mo.key} className="py-2 pr-2">
                      <div className="flex flex-col gap-1">
                        {input(m.id, mo.key, 'achieved', c.source === 'entered' ? String(c.achieved) : '', c.source === 'joinings' && c.achieved ? String(c.achieved) : '0')}
                        {input(m.id, mo.key, 'target', c.target_set ? String(c.target) : '', String(m.default_target || 'target'), true)}
                      </div>
                    </td>
                  );
                })}
                <td className="py-2 pl-2 tabular-nums whitespace-nowrap">
                  <span className={clsx('font-semibold', m.ytd_achieved >= m.ytd_target && m.ytd_target ? 'text-emerald-600' : 'text-gray-900')}>{lakh(m.ytd_achieved)}</span>
                  <span className="text-gray-400"> / {lakh(m.ytd_target)}</span>
                  <p className="text-xs text-gray-400">{pct(m.ytd_achieved, m.ytd_target)}%</p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const TONE: Record<string, { chip: string; label: string; box: string }> = {
  win: { chip: 'bg-emerald-100 text-emerald-700', label: 'Win', box: 'border-emerald-100 bg-emerald-50/60' },
  good: { chip: 'bg-emerald-100 text-emerald-700', label: 'Win', box: 'border-emerald-100 bg-emerald-50/60' },
  boost: { chip: 'bg-violet-100 text-violet-700', label: 'Level up', box: 'border-violet-100 bg-violet-50/60' },
  warn: { chip: 'bg-violet-100 text-violet-700', label: 'Level up', box: 'border-violet-100 bg-violet-50/60' },
  info: { chip: 'bg-sky-100 text-sky-700', label: 'FYI', box: 'border-sky-100 bg-sky-50/60' },
};
const MEDALS = ['🥇', '🥈', '🥉'];

export default function MyPerformancePage() {
  const { user, isRole } = useAuth();
  const isAdmin = isRole('Super Admin');
  const [days, setDays] = useState(7);
  const [memberId, setMemberId] = useState<string>('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [strategies, setStrategies] = useState<{ title: string; detail: string }[] | null>(null);
  const [stratBusy, setStratBusy] = useState(false);
  const [stratErr, setStratErr] = useState('');
  const [team, setTeam] = useState<{ id: string; name: string }[]>([]);

  const viewing = memberId || user?.id || '';
  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true); setError(''); setStrategies(null);
    try {
      const q = new URLSearchParams({ days: String(days) });
      if (memberId && memberId !== user.id) q.set('member_id', memberId);
      setData(await call(`/api/performance?${q}`));
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }, [days, memberId, user]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!isAdmin) return;
    call('/api/performance/team?days=7').then(d => setTeam(d.team.map((m: any) => ({ id: m.id, name: m.name })))).catch(() => {});
  }, [isAdmin]);

  const getStrategies = async () => {
    setStratBusy(true); setStratErr('');
    try {
      const body: any = { days };
      if (memberId && memberId !== user?.id) body.member_id = memberId;
      const r = await call('/api/performance/strategies', { method: 'POST', body: JSON.stringify(body) });
      setStrategies(r.strategies);
    } catch (e: any) { setStratErr(e.message); }
    finally { setStratBusy(false); }
  };

  const isSelf = !memberId || memberId === user?.id;
  const f = data?.funnel || {};
  const r = data?.revenue;
  const name = firstName(isSelf ? user?.name : data?.member?.name);
  const quote = useMemo(() => quoteFor(viewing || 'x'), [viewing]);
  const dailyTarget = Math.round((data?.cv_target_per_week || 42) / 7);
  const maxDay = Math.max(1, dailyTarget + 1, ...(data?.series || []).map((s: any) => s.n));
  const rank = data ? data.leaderboard.findIndex((m: any) => m.you) + 1 : 0;
  const targetMet = !!data && f.sourced >= data.cv_target;
  const intRate = pct(f.reached_interview, f.sourced);
  const streak = data?.streak || 0;
  const bestDay = data?.best_day ?? Math.max(0, ...(data?.series || []).map((s: any) => s.n));

  const badges: { emoji: string; label: string }[] = [];
  if (data) {
    if (streak >= 2) badges.push({ emoji: '🔥', label: `${streak}-day streak` });
    if (rank === 1 && f.sourced > 0) badges.push({ emoji: '👑', label: 'Top sourcer' });
    else if (rank > 1 && rank <= 3 && f.sourced > 0) badges.push({ emoji: MEDALS[rank - 1], label: `#${rank} on the board` });
    if (targetMet) badges.push({ emoji: '🎯', label: 'Target smashed' });
    if (f.sourced >= 5 && intRate >= data.team_avg_interview_rate) badges.push({ emoji: '🧲', label: 'Interview magnet' });
    if (bestDay >= dailyTarget * 2) badges.push({ emoji: '⚡', label: `${bestDay} CVs in one day` });
    if (r?.month.achieved > 0) badges.push({ emoji: '💸', label: 'Revenue on the board' });
    if (!badges.length) badges.push({ emoji: '🌱', label: 'Warming up' });
  }

  return (
    <div className="space-y-5 max-w-6xl">
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">{error}</div>}

      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 p-5 sm:p-7 text-white shadow-lg">
        <div aria-hidden className="pointer-events-none absolute -top-16 -right-10 w-64 h-64 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-amber-300/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-2 mb-5">
          <span className="inline-flex items-center gap-1 text-xs text-white/80"><Lock className="w-3 h-3" />Only {isSelf ? 'you' : name} and Super Admins can see this</span>
          <div className="flex-1" />
          {isAdmin && (
            <select value={viewing} onChange={e => setMemberId(e.target.value)} aria-label="Team member"
              className="max-w-[180px] px-3 py-1.5 rounded-full text-sm bg-white/15 text-white ring-1 ring-white/30 [&>option]:text-gray-900">
              <option value={user?.id}>Me ({user?.name})</option>
              {team.filter(m => m.id !== user?.id).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          <div className="inline-flex rounded-full bg-white/15 p-0.5 ring-1 ring-white/25" role="tablist" aria-label="Period">
            {[7, 30, 90].map(d => (
              <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)}
                className={clsx('px-3 py-1 rounded-full text-sm font-semibold transition', days === d ? 'bg-white text-violet-700' : 'text-white/90 hover:bg-white/10')}>
                {d} days
              </button>
            ))}
          </div>
          <button onClick={load} className="p-1.5 rounded-full bg-white/15 ring-1 ring-white/25 hover:bg-white/25" aria-label="Refresh"><RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} /></button>
        </div>

        <div className="relative flex flex-col sm:flex-row sm:items-center gap-6">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {isSelf ? `${greeting()}, ${name}` : `${name}'s space`} <span className="inline-block" aria-hidden>{targetMet ? '🎉' : '✨'}</span>
            </h1>
            <p className="mt-1 text-white/90 text-sm">
              {!data ? 'Loading your numbers…'
                : targetMet ? 'Target smashed this period. You\'re on fire.'
                : f.sourced > 0 ? `${data.cv_target - f.sourced} CVs to go for your ${days}-day target. You've got this.`
                : 'New period, clean slate. Let\'s get the first CV in.'}
            </p>
            <blockquote className="mt-4 rounded-2xl bg-white/10 ring-1 ring-white/20 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wider text-white/70 font-semibold">Quote of the day</p>
              <p className="mt-1 text-base sm:text-lg font-semibold leading-snug">“{quote}”</p>
            </blockquote>
            {data && <div className="mt-4 flex flex-wrap gap-2">{badges.map(b => <Badge key={b.label} {...b} />)}</div>}
          </div>
          {data && <div className="self-center"><Ring value={f.sourced} max={data.cv_target} /></div>}
        </div>
      </section>

      {data && (
        <>
          {/* Stat tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { e: '📄', l: 'CVs sourced', v: f.sourced, s: `${pct(f.sourced, data.cv_target)}% of target`, c: 'from-indigo-50 to-violet-100' },
              { e: '📤', l: 'Reached client', v: f.submitted, s: f.sourced ? `${pct(f.submitted, f.sourced)}% of your CVs` : 'Nothing yet', c: 'from-sky-50 to-cyan-100' },
              { e: '🎤', l: 'Interviews held', v: f.interviews, s: `${f.reached_interview} CVs reached interview`, c: 'from-fuchsia-50 to-pink-100' },
              { e: '🤝', l: 'Joined', v: f.joins, s: `${f.offers} offered`, c: 'from-emerald-50 to-teal-100' },
            ].map(t => (
              <div key={t.l} className={clsx('rounded-2xl bg-gradient-to-br p-4 shadow-sm', t.c)}>
                <p className="text-xs font-medium text-gray-600"><span aria-hidden>{t.e}</span> {t.l}</p>
                <p className="mt-1 text-3xl font-extrabold text-gray-900 tabular-nums">{t.v}</p>
                <p className="text-xs text-gray-500">{t.s}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
            <Card title={`Your ${days}-day grind`} emoji="📈"
              right={<span className="text-xs font-medium text-gray-500">{streak > 0 ? `🔥 ${streak}-day streak` : 'Start a streak today'}</span>}>
              <div className="relative h-36 mt-2">
                <div className="absolute inset-x-0 border-t-2 border-dashed border-amber-300 z-10" style={{ bottom: `${(dailyTarget / maxDay) * 100}%` }}>
                  <span className="absolute right-0 -top-5 text-[10px] font-semibold text-amber-600">daily goal {dailyTarget}</span>
                </div>
                <div className="absolute inset-0 flex items-end gap-[2px]" aria-label="CVs sourced per day">
                  {data.series.map((s: any) => (
                    <div key={s.day} className="flex-1 flex flex-col justify-end h-full" title={`${shortDay(s.day)}: ${s.n} CVs`}>
                      <div className={clsx('w-full rounded-t-md',
                        s.n >= dailyTarget ? 'bg-gradient-to-t from-emerald-400 to-teal-300' : s.n ? 'bg-gradient-to-t from-indigo-500 to-fuchsia-400' : 'bg-gray-100')}
                        style={{ height: `${Math.max(4, (s.n / maxDay) * 100)}%` }} />
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex justify-between text-[10px] text-gray-400 mt-1.5">
                <span>{shortDay(data.series[0]?.day)}</span>
                <span>Best day: {bestDay} CVs</span>
                <span>{shortDay(data.series[data.series.length - 1]?.day)}</span>
              </div>
            </Card>

            <Card title="The journey of your CVs" emoji="🚀">
              <div className="space-y-3">
                {[['Sourced', f.sourced], ['Reached client', f.submitted], ['Reached interview', f.reached_interview], ['Offered', f.offers], ['Joined', f.joins]].map(([label, v]: any, i) => (
                  <div key={label} className="flex items-center gap-3">
                    <span className="w-28 sm:w-32 text-sm text-gray-600">{label}</span>
                    <div className="flex-1"><Bar value={v} max={Math.max(1, f.sourced)} tone={i >= 3 && v > 0 ? 'good' : 'brand'} /></div>
                    <span className="w-16 text-right text-sm font-bold tabular-nums">{v}{i > 0 && f.sourced ? <span className="text-xs font-normal text-gray-400"> {pct(v, f.sourced)}%</span> : ''}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs text-gray-500">Interview rate: you {intRate}%, team {data.team_avg_interview_rate}% (90 days).</p>
            </Card>
          </div>

          <Card title="Your game plan" emoji="🧠">
            <ul className="grid gap-2.5 md:grid-cols-2">
              {data.insights.map((i: any, k: number) => {
                const t = TONE[i.tone] || TONE.info;
                return (
                  <li key={k} className={clsx('rounded-xl border p-3 text-sm text-gray-800', t.box)}>
                    <span className={clsx('inline-block mb-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide', t.chip)}>{t.label}</span>
                    <p>{i.text}</p>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title="Money moves" emoji="💸"
            right={<button onClick={getStrategies} disabled={stratBusy} className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:opacity-90 disabled:opacity-60 text-white rounded-full text-xs font-semibold shadow-sm">
              <Sparkles className="w-3.5 h-3.5" />{stratBusy ? 'Cooking up ideas…' : 'Get my AI game plan'}</button>}>
            {!r.month.target && <p className="mb-4 text-sm text-gray-500">No revenue target set yet.{isAdmin ? ' Set it in the team overview below.' : ' Ask a Super Admin to set it.'}</p>}
            <div className="grid gap-4 md:grid-cols-2">
              {[{ k: 'month', label: r.month.label, p: r.month }, { k: 'quarter', label: r.quarter.label, p: r.quarter }].map(({ k, label, p }) => {
                const done = p.target > 0 && p.achieved >= p.target;
                const need = k === 'month' ? r.joins_needed_month : r.joins_needed_quarter;
                return (
                  <div key={k} className={clsx('rounded-2xl border p-4', done ? 'border-emerald-200 bg-emerald-50/60' : 'border-gray-100')}>
                    <p className="text-xs text-gray-500">{label} · {p.daysLeft} day{p.daysLeft === 1 ? '' : 's'} left</p>
                    <p className="mt-1 text-2xl font-extrabold text-gray-900 tabular-nums">{lakh(p.achieved)}<span className="text-sm font-medium text-gray-400"> / {lakh(p.target)}</span></p>
                    <div className="mt-2"><Bar value={p.achieved} max={p.target} tone={done ? 'good' : 'warm'} /></div>
                    <p className="mt-2 text-xs text-gray-600">
                      {!p.target ? 'No target yet' : done ? '🎉 Target done. Everything from here is bonus.' : `${lakh(p.remaining)} to go${r.avg_fee && need ? ` · about ${need} joining${need === 1 ? '' : 's'} at ${lakh(r.avg_fee)} each` : ''}`}
                    </p>
                  </div>
                );
              })}
            </div>
            <FyJourney fy={r.fy} />
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              {[['🗂️', 'With client', r.pipeline.with_client], ['🎤', 'Interviewing', r.pipeline.interviewing], ['📝', 'Offered', r.pipeline.offered]].map(([e, l, v]: any) => (
                <div key={l} className="rounded-xl bg-gray-50 py-3"><p className="text-xl font-extrabold tabular-nums">{v}</p><p className="text-xs text-gray-500"><span aria-hidden>{e}</span> {l}</p></div>
              ))}
            </div>
            {r.avg_fee > 0 && <p className="mt-2 text-xs text-gray-400">Average fee {lakh(r.avg_fee)}, based on {r.avg_fee_source}.{r.pipeline.offered ? ` Your ${r.pipeline.offered} offered candidate${r.pipeline.offered === 1 ? '' : 's'} could bring about ${lakh(r.offered_value)} when they join.` : ''}</p>}

            {stratErr && <p className="mt-4 text-sm text-red-600">{stratErr}</p>}
            {strategies && (
              <div className="mt-5 rounded-2xl bg-gradient-to-br from-indigo-50 to-fuchsia-50 p-4">
                <p className="text-sm font-bold text-gray-900">✨ Game plan for {isSelf ? 'you' : name}</p>
                <ol className="mt-2 space-y-2.5">
                  {strategies.map((s, k) => (
                    <li key={k} className="flex gap-3 text-sm"><span className="w-6 h-6 shrink-0 rounded-full bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white text-xs font-bold flex items-center justify-center">{k + 1}</span>
                      <span><span className="font-semibold text-gray-900">{s.title}.</span> <span className="text-gray-700">{s.detail}</span></span></li>
                  ))}
                </ol>
              </div>
            )}

            {r.placements.length > 0 && (
              <div className="mt-5">
                <p className="text-sm font-bold text-gray-900">🎊 Joinings this quarter</p>
                <div className="overflow-x-auto">
                  <table className="mt-2 w-full text-sm min-w-[480px]">
                    <tbody>{r.placements.map((p: any) => (
                      <tr key={p.id} className="border-b border-gray-50">
                        <td className="py-1.5 pr-3 font-semibold">{p.candidate}</td><td className="py-1.5 pr-3 text-gray-500">{p.title}, {p.client}</td>
                        <td className="py-1.5 pr-3 text-gray-500">{shortDay(p.joining_date)}</td><td className="py-1.5 pr-3 tabular-nums">{p.offered_ctc} LPA</td>
                        <td className="py-1.5 text-right font-bold text-emerald-700 tabular-nums">{lakh(p.invoice_amount)}</td>
                      </tr>))}</tbody>
                  </table>
                </div>
              </div>
            )}
            {isAdmin && <MissingDetails rows={r.missing_details} onSaved={load} />}
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Leaderboard" emoji="🏆" right={<span className="text-xs text-gray-400">last {days} days</span>}>
              <div className="space-y-1.5">
                {data.leaderboard.map((m: any, k: number) => (
                  <div key={m.id} className={clsx('flex items-center gap-3 rounded-xl px-2 py-1.5', m.you && 'bg-gradient-to-r from-indigo-50 to-fuchsia-50 ring-1 ring-violet-100')}>
                    <span className="w-6 text-center text-sm tabular-nums">{MEDALS[k] || <span className="text-xs text-gray-400">{k + 1}</span>}</span>
                    <span className={clsx('w-28 sm:w-36 truncate text-sm', m.you ? 'font-bold text-violet-700' : 'text-gray-700')}>{m.you ? `${firstName(m.name)} (you)` : m.name}</span>
                    <div className="flex-1"><Bar value={m.sourced} max={Math.max(data.cv_target, data.leaderboard[0]?.sourced || 0)} tone={m.sourced >= data.cv_target ? 'good' : 'brand'} /></div>
                    <span className="w-8 text-right text-sm font-bold tabular-nums">{m.sourced}</span>
                    <span className="hidden sm:inline w-14 text-right text-xs text-gray-400 tabular-nums">{m.interviews} int.</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-gray-400">Target: {data.cv_target} CVs. The board only shows CVs and interviews, never revenue.</p>
            </Card>

            <Card title="Where your CVs landed" emoji="🎯">
              {data.clients.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[380px]">
                    <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                      <th className="py-1.5 font-medium">Client</th><th className="py-1.5 font-medium text-right">CVs</th><th className="py-1.5 font-medium text-right">Share</th>
                      <th className="py-1.5 font-medium text-right">Your int. rate</th><th className="py-1.5 font-medium text-right">Team (90d)</th></tr></thead>
                    <tbody>{data.clients.map((c: any) => (
                      <tr key={c.client} className="border-b border-gray-50">
                        <td className="py-1.5 font-medium text-gray-800">{c.client}</td><td className="py-1.5 text-right tabular-nums">{c.sourced}</td>
                        <td className="py-1.5 text-right tabular-nums text-gray-500">{c.share}%</td><td className="py-1.5 text-right tabular-nums">{c.rate}%</td>
                        <td className={clsx('py-1.5 text-right tabular-nums', c.team_rate != null && c.team_rate >= data.team_avg_interview_rate ? 'text-emerald-600 font-semibold' : 'text-gray-500')}>{c.team_rate ?? '—'}%</td>
                      </tr>))}</tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-gray-500">No CVs yet this period. Your first one is waiting 👀</p>}
              {data.team_client_rates.filter((c: any) => c.open_roles > 0).length > 0 && (
                <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">💡 Hot right now: {data.team_client_rates.filter((c: any) => c.open_roles > 0).slice(0, 3).map((c: any) => `${c.client} (${c.rate}% to interview, ${c.open_roles} open)`).join(', ')}.</p>
              )}
            </Card>
          </div>

          {data.am.length > 0 && (
            <Card title="Your AM desk" emoji="🧑‍💼">
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[600px]">
                  <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                    <th className="py-1.5 font-medium">Client</th><th className="py-1.5 pr-4 font-medium text-right">Open roles</th><th className="py-1.5 font-medium">Squad ({days}d)</th>
                    <th className="py-1.5 font-medium text-right">CVs</th><th className="py-1.5 font-medium text-right">Reached client</th><th className="py-1.5 font-medium text-right">Interviews</th></tr></thead>
                  <tbody>{data.am.map((a: any) => (
                    <tr key={a.client} className="border-b border-gray-50 align-top">
                      <td className="py-2 font-medium text-gray-800">{a.client}</td><td className="py-2 pr-4 text-right tabular-nums">{a.open_roles}</td>
                      <td className="py-2 text-gray-600">{a.contributor_names.length ? a.contributor_names.join(', ') : <span className="text-violet-700">Needs a squad 📣</span>}</td>
                      <td className="py-2 text-right tabular-nums">{a.cvs}</td><td className="py-2 text-right tabular-nums">{a.submitted}</td><td className="py-2 text-right tabular-nums">{a.interviews}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {isAdmin && <div className="space-y-5"><TeamAdmin days={days} onOpen={(id) => { setMemberId(id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} /></div>}
    </div>
  );
}

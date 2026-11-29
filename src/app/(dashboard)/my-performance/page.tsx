'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getToken } from '@/lib/api';
import { Sparkles, TrendingUp, Users, IndianRupee, Target, AlertTriangle, CheckCircle2, Info, RefreshCw } from 'lucide-react';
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

function Card({ title, icon: Icon, children, right, className }: { title: string; icon?: any; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <section className={clsx('bg-white rounded-xl border border-gray-100 p-5', className)}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">{Icon && <Icon className="w-4 h-4 text-fx-600" />}{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Bar({ value, max, tone = 'fx' }: { value: number; max: number; tone?: 'fx' | 'good' | 'warn' }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
      <div className={clsx('h-full rounded-full transition-all', tone === 'good' ? 'bg-emerald-500' : tone === 'warn' ? 'bg-amber-500' : 'bg-fx-600')} style={{ width: `${w}%` }} />
    </div>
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
    <div className="mt-5 border-t border-gray-100 pt-4">
      <p className="text-sm font-semibold text-gray-900">Joinings missing offer details</p>
      <p className="text-xs text-gray-500 mt-0.5">Revenue counts only once the offered fixed CTC and joining date are entered. Fee = CTC × client fee %.</p>
      <div className="mt-3 space-y-2">
        {rows.map(r => {
          const v = vals[r.pipeline_id] || { ctc: '', date: '' };
          const fee = parseFloat(v.ctc) > 0 ? parseFloat(v.ctc) * 100000 * r.fee_percent / 100 : 0;
          return (
            <div key={r.pipeline_id} className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50/60 border border-amber-100 px-3 py-2">
              <div className="min-w-[200px] flex-1">
                <p className="text-sm font-medium text-gray-900">{r.candidate}</p>
                <p className="text-xs text-gray-500">{r.title}, {r.client}{showOwner && r.owner ? ` · ${r.owner}` : ''}</p>
              </div>
              <label className="text-xs text-gray-500">Offered fixed CTC
                <input type="number" step="0.01" min="0" value={v.ctc} placeholder="LPA" aria-label="Offered fixed CTC in lakhs"
                  onChange={e => setVals(s => ({ ...s, [r.pipeline_id]: { ...v, ctc: e.target.value } }))}
                  className="ml-2 w-20 px-2 py-1 border border-gray-200 rounded text-sm" />
              </label>
              <label className="text-xs text-gray-500">Joined on
                <input type="date" value={v.date} aria-label="Joining date"
                  onChange={e => setVals(s => ({ ...s, [r.pipeline_id]: { ...v, date: e.target.value } }))}
                  className="ml-2 px-2 py-1 border border-gray-200 rounded text-sm" />
              </label>
              <span className="text-xs text-gray-500 w-28">{fee ? `Fee ${lakh(fee)} (${r.fee_percent}%)` : `${r.fee_percent}% fee`}</span>
              <button onClick={() => save(r)} disabled={busy === r.pipeline_id || !v.ctc || !v.date}
                className="px-3 py-1.5 bg-fx-600 hover:bg-fx-700 disabled:opacity-50 text-white rounded-lg text-xs font-medium">
                {busy === r.pipeline_id ? 'Saving…' : 'Save'}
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
    <Card title="Team overview (Super Admin only)" icon={Users}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
              <th className="py-2 pr-3 font-medium">Member</th>
              <th className="py-2 pr-3 font-medium">CVs ({days}d) / {data.cv_target}</th>
              <th className="py-2 pr-3 font-medium">Interviews</th>
              <th className="py-2 pr-3 font-medium">Monthly target (₹ lakh)</th>
              <th className="py-2 pr-3 font-medium">{data.month.label}</th>
              <th className="py-2 pr-3 font-medium">{data.quarter.label}</th>
              <th className="py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {data.team.map((m: any) => (
              <tr key={m.id} className="border-b border-gray-50">
                <td className="py-2 pr-3"><p className="font-medium text-gray-900">{m.name}</p><p className="text-xs text-gray-400">{m.role}</p></td>
                <td className="py-2 pr-3 w-44"><div className="flex items-center gap-2"><span className="tabular-nums w-8">{m.sourced}</span><div className="flex-1"><Bar value={m.sourced} max={data.cv_target} tone={m.sourced >= data.cv_target ? 'good' : 'fx'} /></div></div></td>
                <td className="py-2 pr-3 tabular-nums">{m.interviews}</td>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-1.5">
                    <input type="number" step="0.1" min="0" value={targets[m.id] ?? ''} onChange={e => setTargets(t => ({ ...t, [m.id]: e.target.value }))}
                      className="w-20 px-2 py-1 border border-gray-200 rounded text-sm" aria-label={`Monthly target for ${m.name} in lakhs`} placeholder="e.g. 3.5" />
                    <button onClick={() => saveTarget(m.id)} className="text-xs font-medium text-fx-600 hover:underline">{saved === m.id ? 'Saved' : 'Save'}</button>
                  </div>
                </td>
                <td className="py-2 pr-3 tabular-nums">{lakh(m.month_achieved)}{m.monthly_target ? <span className="text-gray-400"> / {lakh(m.monthly_target)}</span> : ''}</td>
                <td className="py-2 pr-3 tabular-nums">{lakh(m.quarter_achieved)}{m.monthly_target ? <span className="text-gray-400"> / {lakh(m.monthly_target * 3)}</span> : ''}
                  {m.missing_details > 0 && <span className="ml-2 text-xs text-amber-700">{m.missing_details} missing</span>}</td>
                <td className="py-2 text-right"><button onClick={() => onOpen(m.id)} className="text-xs font-medium text-fx-600 hover:underline">Open page</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <MissingDetails rows={missing} onSaved={load} showOwner />
    </Card>
  );
}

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
  const maxDay = Math.max(1, ...(data?.series || []).map((s: any) => s.n), Math.ceil((data?.cv_target_per_week || 42) / 7));

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px]">
          <h1 className="text-lg font-semibold text-gray-900">{isSelf ? 'My performance' : `${data?.member?.name || ''}: performance`}</h1>
          <p className="text-xs text-gray-500">Visible only to {isSelf ? 'you' : 'this team member'} and Super Admins.</p>
        </div>
        {isAdmin && (
          <select value={viewing} onChange={e => setMemberId(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white" aria-label="Team member">
            <option value={user?.id}>Me ({user?.name})</option>
            {team.filter(m => m.id !== user?.id).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
        <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5" role="tablist" aria-label="Period">
          {[7, 30, 90].map(d => (
            <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)}
              className={clsx('px-3 py-1.5 rounded-md text-sm font-medium', days === d ? 'bg-fx-600 text-white' : 'text-gray-600 hover:bg-gray-50')}>
              {d} days
            </button>
          ))}
        </div>
        <button onClick={load} className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50" aria-label="Refresh"><RefreshCw className={clsx('w-4 h-4 text-gray-500', loading && 'animate-spin')} /></button>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
      {!data && loading && <div className="py-20 text-center text-sm text-gray-400">Loading your numbers…</div>}

      {data && (
        <>
          <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
            <Card title={`Sourcing: last ${days} days`} icon={Target}>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-4xl font-bold text-gray-900 tabular-nums">{f.sourced}<span className="text-lg font-medium text-gray-400"> / {data.cv_target} CVs</span></p>
                  <p className={clsx('text-sm mt-1', f.sourced >= data.cv_target ? 'text-emerald-700' : 'text-gray-500')}>
                    {f.sourced >= data.cv_target ? 'Target met.' : `${data.cv_target - f.sourced} more to reach the target (${data.cv_target_per_week} a week).`}
                  </p>
                </div>
                <p className="text-2xl font-bold text-fx-700 tabular-nums">{pct(f.sourced, data.cv_target)}%</p>
              </div>
              <div className="mt-3"><Bar value={f.sourced} max={data.cv_target} tone={f.sourced >= data.cv_target ? 'good' : 'fx'} /></div>
              <div className="mt-5 flex items-end gap-[2px] h-24" aria-label="CVs sourced per day">
                {data.series.map((s: any) => (
                  <div key={s.day} className="flex-1 flex flex-col items-center justify-end h-full group" title={`${shortDay(s.day)}: ${s.n} CVs`}>
                    <div className={clsx('w-full rounded-t', s.n ? 'bg-fx-500 group-hover:bg-fx-700' : 'bg-gray-100')} style={{ height: `${Math.max(4, (s.n / maxDay) * 100)}%` }} />
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-[10px] text-gray-400 mt-1">
                <span>{shortDay(data.series[0]?.day)}</span><span>Daily target: {Math.round(data.cv_target_per_week / 7)}</span><span>{shortDay(data.series[data.series.length - 1]?.day)}</span>
              </div>
            </Card>

            <Card title="Where your CVs went" icon={TrendingUp}>
              <div className="space-y-2.5">
                {[['Sourced', f.sourced], ['Reached client', f.submitted], ['Reached interview', f.reached_interview], ['Offered', f.offers], ['Joined', f.joins]].map(([label, v]: any, i) => (
                  <div key={label} className="flex items-center gap-3">
                    <span className="w-32 text-sm text-gray-600">{label}</span>
                    <div className="flex-1"><Bar value={v} max={Math.max(1, f.sourced)} tone={i >= 3 && v > 0 ? 'good' : 'fx'} /></div>
                    <span className="w-16 text-right text-sm font-semibold tabular-nums">{v}{i > 0 && f.sourced ? <span className="text-xs font-normal text-gray-400"> {pct(v, f.sourced)}%</span> : ''}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs text-gray-500">{f.interviews} interview{f.interviews === 1 ? '' : 's'} held for your candidates in this period. Team interview rate (90 days): {data.team_avg_interview_rate}%.</p>
            </Card>
          </div>

          <Card title="What your numbers say" icon={Sparkles}>
            <ul className="space-y-2.5">
              {data.insights.map((i: any, k: number) => (
                <li key={k} className="flex gap-2.5 text-sm text-gray-700">
                  {i.tone === 'good' ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" /> : i.tone === 'warn' ? <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" /> : <Info className="w-4 h-4 mt-0.5 shrink-0 text-fx-600" />}
                  <span>{i.text}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Revenue" icon={IndianRupee}
            right={<button onClick={getStrategies} disabled={stratBusy} className="flex items-center gap-1.5 px-3 py-1.5 bg-fx-600 hover:bg-fx-700 disabled:opacity-60 text-white rounded-lg text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />{stratBusy ? 'Thinking…' : 'Get strategies to close the gap'}</button>}>
            {!r.month.target && <p className="mb-4 text-sm text-gray-500">No revenue target set yet.{isAdmin ? ' Set it in the team overview below.' : ' Ask a Super Admin to set it.'}</p>}
            <div className="grid gap-5 md:grid-cols-2">
              {[{ k: 'month', label: r.month.label, p: r.month }, { k: 'quarter', label: r.quarter.label, p: r.quarter }].map(({ k, label, p }) => (
                <div key={k} className="rounded-lg border border-gray-100 p-4">
                  <p className="text-xs text-gray-500">{label} · {p.daysLeft} day{p.daysLeft === 1 ? '' : 's'} left</p>
                  <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{lakh(p.achieved)}<span className="text-sm font-medium text-gray-400"> / {lakh(p.target)}</span></p>
                  <div className="mt-2"><Bar value={p.achieved} max={p.target} tone={p.target && p.achieved >= p.target ? 'good' : 'fx'} /></div>
                  <p className="mt-2 text-xs text-gray-500">
                    {p.target ? (p.remaining > 0 ? `${lakh(p.remaining)} to go` : 'Target met') : 'No target'}
                    {p.remaining > 0 && r.avg_fee ? ` · about ${k === 'month' ? r.joins_needed_month : r.joins_needed_quarter} joining${(k === 'month' ? r.joins_needed_month : r.joins_needed_quarter) === 1 ? '' : 's'} at ${lakh(r.avg_fee)} each` : ''}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              {[['With client', r.pipeline.with_client], ['Interviewing', r.pipeline.interviewing], ['Offered', r.pipeline.offered]].map(([l, v]: any) => (
                <div key={l} className="rounded-lg bg-gray-50 py-2.5"><p className="text-lg font-bold tabular-nums">{v}</p><p className="text-xs text-gray-500">{l}</p></div>
              ))}
            </div>
            {r.avg_fee > 0 && <p className="mt-2 text-xs text-gray-400">Average fee {lakh(r.avg_fee)}, based on {r.avg_fee_source}.{r.pipeline.offered ? ` Your ${r.pipeline.offered} offered candidate${r.pipeline.offered === 1 ? '' : 's'} could add about ${lakh(r.offered_value)} when they join.` : ''}</p>}

            {stratErr && <p className="mt-4 text-sm text-red-600">{stratErr}</p>}
            {strategies && (
              <div className="mt-5 border-t border-gray-100 pt-4">
                <p className="text-sm font-semibold text-gray-900">Strategies for {isSelf ? 'you' : data.member.name}</p>
                <ol className="mt-2 space-y-2.5">
                  {strategies.map((s, k) => (
                    <li key={k} className="flex gap-3 text-sm"><span className="w-5 h-5 shrink-0 rounded-full bg-fx-50 text-fx-700 text-xs font-bold flex items-center justify-center">{k + 1}</span>
                      <span><span className="font-medium text-gray-900">{s.title}.</span> <span className="text-gray-600">{s.detail}</span></span></li>
                  ))}
                </ol>
              </div>
            )}

            {r.placements.length > 0 && (
              <div className="mt-5 border-t border-gray-100 pt-4">
                <p className="text-sm font-semibold text-gray-900">Joinings this quarter</p>
                <table className="mt-2 w-full text-sm">
                  <tbody>{r.placements.map((p: any) => (
                    <tr key={p.id} className="border-b border-gray-50">
                      <td className="py-1.5 pr-3 font-medium">{p.candidate}</td><td className="py-1.5 pr-3 text-gray-500">{p.title}, {p.client}</td>
                      <td className="py-1.5 pr-3 text-gray-500">{shortDay(p.joining_date)}</td><td className="py-1.5 pr-3 tabular-nums">{p.offered_ctc} LPA</td>
                      <td className="py-1.5 text-right font-semibold tabular-nums">{lakh(p.invoice_amount)}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
            <MissingDetails rows={r.missing_details} onSaved={load} />
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={`Team sourcing: last ${days} days`} icon={Users}>
              <div className="space-y-2">
                {data.leaderboard.map((m: any, k: number) => (
                  <div key={m.id} className={clsx('flex items-center gap-3 rounded-lg px-2 py-1', m.you && 'bg-fx-50')}>
                    <span className="w-5 text-xs text-gray-400 tabular-nums">{k + 1}</span>
                    <span className={clsx('w-36 truncate text-sm', m.you ? 'font-semibold text-fx-700' : 'text-gray-700')}>{m.you ? `${m.name} (you)` : m.name}</span>
                    <div className="flex-1"><Bar value={m.sourced} max={Math.max(data.cv_target, data.leaderboard[0]?.sourced || 0)} tone={m.sourced >= data.cv_target ? 'good' : 'fx'} /></div>
                    <span className="w-10 text-right text-sm font-semibold tabular-nums">{m.sourced}</span>
                    <span className="w-16 text-right text-xs text-gray-400 tabular-nums">{m.interviews} int.</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-gray-400">Target for this period: {data.cv_target} CVs. Only sourcing and interview counts are shared with the team.</p>
            </Card>

            <Card title="Your CVs by client" icon={TrendingUp}>
              {data.clients.length ? (
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                    <th className="py-1.5 font-medium">Client</th><th className="py-1.5 font-medium text-right">CVs</th><th className="py-1.5 font-medium text-right">Share</th>
                    <th className="py-1.5 font-medium text-right">Your int. rate</th><th className="py-1.5 font-medium text-right">Team rate (90d)</th></tr></thead>
                  <tbody>{data.clients.map((c: any) => (
                    <tr key={c.client} className="border-b border-gray-50">
                      <td className="py-1.5 font-medium text-gray-800">{c.client}</td><td className="py-1.5 text-right tabular-nums">{c.sourced}</td>
                      <td className="py-1.5 text-right tabular-nums text-gray-500">{c.share}%</td><td className="py-1.5 text-right tabular-nums">{c.rate}%</td>
                      <td className={clsx('py-1.5 text-right tabular-nums', c.team_rate != null && c.team_rate >= data.team_avg_interview_rate ? 'text-emerald-700' : 'text-gray-500')}>{c.team_rate ?? '—'}%</td>
                    </tr>))}</tbody>
                </table>
              ) : <p className="text-sm text-gray-500">No CVs sourced in this period.</p>}
              {data.team_client_rates.filter((c: any) => c.open_roles > 0).length > 0 && (
                <p className="mt-3 text-xs text-gray-500">Best-converting clients with open roles: {data.team_client_rates.filter((c: any) => c.open_roles > 0).slice(0, 3).map((c: any) => `${c.client} (${c.rate}%, ${c.open_roles} open)`).join(', ')}.</p>
              )}
            </Card>
          </div>

          {data.am.length > 0 && (
            <Card title="Requirements you manage as AM" icon={Users}>
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                  <th className="py-1.5 font-medium">Client</th><th className="py-1.5 pr-4 font-medium text-right">Open roles</th><th className="py-1.5 font-medium">Who worked them ({days}d)</th>
                  <th className="py-1.5 font-medium text-right">CVs</th><th className="py-1.5 font-medium text-right">Reached client</th><th className="py-1.5 font-medium text-right">Interviews</th></tr></thead>
                <tbody>{data.am.map((a: any) => (
                  <tr key={a.client} className="border-b border-gray-50 align-top">
                    <td className="py-2 font-medium text-gray-800">{a.client}</td><td className="py-2 pr-4 text-right tabular-nums">{a.open_roles}</td>
                    <td className="py-2 text-gray-600">{a.contributor_names.length ? a.contributor_names.join(', ') : <span className="text-amber-700">Nobody yet</span>}</td>
                    <td className="py-2 text-right tabular-nums">{a.cvs}</td><td className="py-2 text-right tabular-nums">{a.submitted}</td><td className="py-2 text-right tabular-nums">{a.interviews}</td>
                  </tr>))}</tbody>
              </table>
            </Card>
          )}
        </>
      )}

      {isAdmin && <TeamAdmin days={days} onOpen={(id) => { setMemberId(id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />}
    </div>
  );
}

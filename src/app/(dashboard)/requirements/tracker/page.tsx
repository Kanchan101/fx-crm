'use client';

import { useState, useEffect, useCallback, useMemo, Fragment } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { api, getToken } from '@/lib/api';
import { Search, Download, ExternalLink, RefreshCw } from 'lucide-react';
import clsx from 'clsx';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const STATUSES = ['Open', 'On Hold', 'Closed', 'Filled'];
const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
const DIFFICULTIES = ['L1', 'L2', 'L3'];

interface Position {
  id: string; title: string; status: string; priority: string; difficulty: string | null;
  location: string; positions_count: number; date_assigned: string | null;
  exp_min: number | null; exp_max: number | null; ctc_min: number | null; ctc_max: number | null;
  budget_note: string | null; skills: string | null; tracker_comment: string | null;
  am_id: string | null; am_name: string | null; client_id: string; client_name: string;
  spoc_id: string | null; spoc_name: string | null; client_spoc_name: string | null;
  cv_submitted: number; screen_selected: number; interviews_done: number; selected: number; rejected: number;
  active_pipeline: number;
}
interface TeamMember { id: string; name: string; role: string; is_active?: boolean }
interface Client { id: string; name: string }

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}`, ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

// CTC is stored either in LPA (e.g. 17.5) or in rupees (e.g. 1750000). Show LPA either way.
const lpa = (n: number | null) => n == null || n === 0 ? null : n >= 1000 ? +(n / 100000).toFixed(1) : +n;
const budgetText = (p: Position) => {
  const a = lpa(p.ctc_min), b = lpa(p.ctc_max);
  const range = a && b ? `${a}–${b} LPA` : b ? `Up to ${b} LPA` : a ? `${a}+ LPA` : '';
  return [range, p.budget_note].filter(Boolean).join(' · ');
};
const expText = (p: Position) => p.exp_min || p.exp_max ? `${p.exp_min ?? 0}–${p.exp_max ?? ''} yrs` : '';
const dateText = (d: string | null) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';

const statusTone: Record<string, string> = {
  Open: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'On Hold': 'bg-yellow-50 text-yellow-700 border-yellow-200',
  Closed: 'bg-gray-50 text-gray-500 border-gray-200',
  Filled: 'bg-blue-50 text-blue-700 border-blue-200',
};
const priorityTone: Record<string, string> = {
  Critical: 'text-red-700', High: 'text-orange-700', Medium: 'text-blue-700', Low: 'text-green-700',
};

/** A table cell that edits in place. Saves on change (selects) or on blur / Enter (text). */
function Cell({ value, display, type = 'text', options, canEdit, onSave, className, placeholder, width }: {
  value: string; display?: React.ReactNode; type?: 'text' | 'select' | 'date' | 'textarea';
  options?: { value: string; label: string }[]; canEdit: boolean; onSave: (v: string) => Promise<void>;
  className?: string; placeholder?: string; width?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);

  const commit = async (v: string) => {
    setEditing(false);
    if (v === value) return;
    setState('saving');
    try { await onSave(v); setState('saved'); setTimeout(() => setState('idle'), 1200); }
    catch { setState('error'); setDraft(value); }
  };

  const ring = state === 'saving' ? 'bg-amber-50' : state === 'saved' ? 'bg-emerald-50' : state === 'error' ? 'bg-red-50' : '';
  if (!canEdit) return <td className={clsx('px-2 py-1.5 align-top', className)} style={{ minWidth: width }}>{display ?? value}</td>;

  if (type === 'select') {
    return (
      <td className={clsx('px-1 py-1 align-top transition-colors', ring, className)} style={{ minWidth: width }}>
        <select value={draft} onChange={e => { setDraft(e.target.value); commit(e.target.value); }}
          className="w-full bg-transparent border border-transparent hover:border-gray-200 focus:border-fx-400 rounded px-1 py-0.5 text-xs cursor-pointer">
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options!.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </td>
    );
  }

  return (
    <td className={clsx('px-1 py-1 align-top transition-colors', ring, className)} style={{ minWidth: width }}
      onClick={() => !editing && setEditing(true)} title={state === 'error' ? "Couldn't save. Try again." : 'Click to edit'}>
      {editing ? (
        type === 'textarea' ? (
          <textarea autoFocus value={draft} onChange={e => setDraft(e.target.value)} rows={3}
            onBlur={() => commit(draft)} onKeyDown={e => { if (e.key === 'Escape') { setDraft(value); setEditing(false); } }}
            className="w-full text-xs border border-fx-400 rounded px-1.5 py-1 resize-y" />
        ) : (
          <input autoFocus type={type} value={draft} onChange={e => setDraft(e.target.value)}
            onBlur={() => commit(draft)}
            onKeyDown={e => { if (e.key === 'Enter') commit(draft); if (e.key === 'Escape') { setDraft(value); setEditing(false); } }}
            className="w-full text-xs border border-fx-400 rounded px-1.5 py-1" />
        )
      ) : (
        <div className="min-h-[22px] px-1 py-0.5 rounded hover:bg-gray-50 cursor-text whitespace-pre-wrap break-words">
          {display ?? value ?? ''}{!value && <span className="text-gray-300">{placeholder || '—'}</span>}
        </div>
      )}
    </td>
  );
}

/** Two numbers edited together, e.g. experience 4–6 or budget 17.5–20. */
function RangeCell({ min, max, display, unit, canEdit, onSave, width }: {
  min: number | null; max: number | null; display: string; unit: string; canEdit: boolean;
  onSave: (min: string, max: string) => Promise<void>; width?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [a, setA] = useState(String(min ?? '')); const [b, setB] = useState(String(max ?? ''));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  useEffect(() => { if (!editing) { setA(String(min ?? '')); setB(String(max ?? '')); } }, [min, max, editing]);
  const commit = async () => {
    setEditing(false);
    if (a === String(min ?? '') && b === String(max ?? '')) return;
    setState('saving');
    try { await onSave(a, b); setState('saved'); setTimeout(() => setState('idle'), 1200); } catch { setState('error'); }
  };
  if (!canEdit) return <td className="px-2 py-1.5 align-top" style={{ minWidth: width }}>{display}</td>;
  return (
    <td className={clsx('px-1 py-1 align-top', state === 'saving' && 'bg-amber-50', state === 'saved' && 'bg-emerald-50', state === 'error' && 'bg-red-50')}
      style={{ minWidth: width }} onClick={() => !editing && setEditing(true)}>
      {editing ? (
        <div className="flex items-center gap-1" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) commit(); }}>
          <input autoFocus type="number" step="any" value={a} onChange={e => setA(e.target.value)} onKeyDown={e => e.key === 'Enter' && commit()}
            className="w-14 text-xs border border-fx-400 rounded px-1 py-1" aria-label="From" />
          <span className="text-gray-400">–</span>
          <input type="number" step="any" value={b} onChange={e => setB(e.target.value)} onKeyDown={e => e.key === 'Enter' && commit()}
            className="w-14 text-xs border border-fx-400 rounded px-1 py-1" aria-label="To" />
          <span className="text-[10px] text-gray-400">{unit}</span>
        </div>
      ) : (
        <div className="min-h-[22px] px-1 py-0.5 rounded hover:bg-gray-50 cursor-text">{display || <span className="text-gray-300">—</span>}</div>
      )}
    </td>
  );
}

export default function TrackerPage() {
  const { user, isRole } = useAuth();
  const canEdit = isRole('Super Admin', 'Account Manager');

  const [rows, setRows] = useState<Position[]>([]);
  const [spocs, setSpocs] = useState<Record<string, { id: string; name: string }[]>>({});
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [status, setStatus] = useState('Active');
  const [amFilter, setAmFilter] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [days, setDays] = useState('7');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => { const t = setTimeout(() => setQ(search), 300); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams({ days, status });
      if (amFilter) p.set('am_id', amFilter === 'me' ? user?.id || '' : amFilter);
      if (clientFilter) p.set('client_id', clientFilter);
      if (q) p.set('search', q);
      const data = await call(`/api/tracker?${p}`);
      setRows(data.positions); setSpocs(data.spocs || {});
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }, [days, status, amFilter, clientFilter, q, user?.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    Promise.all([api.team.list(), api.clients.list('')])
      .then(([t, c]: any[]) => { setTeam((t.team || []).filter((m: TeamMember) => m.is_active !== false)); setClients(c.clients || []); })
      .catch(() => {});
  }, []);

  const save = (id: string, patch: Record<string, any>) => async () => {
    await call(`/api/tracker/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    setRows(rs => rs.map(r => {
      if (r.id !== id) return r;
      const next: any = { ...r, ...patch };
      if ('am_id' in patch) next.am_name = team.find(m => m.id === patch.am_id)?.name || null;
      if ('spoc_id' in patch) next.spoc_name = (spocs[r.client_id] || []).find(s => s.id === patch.spoc_id)?.name || null;
      return next;
    }));
  };
  const saveField = (id: string, key: string) => (v: string) => save(id, { [key]: v })();

  // Group rows by AM, like the sheet.
  const groups = useMemo(() => {
    const m = new Map<string, Position[]>();
    rows.forEach(r => { const k = r.am_name || 'Unassigned'; m.set(k, [...(m.get(k) || []), r]); });
    return Array.from(m.entries());
  }, [rows]);

  const sum = (list: Position[], k: keyof Position) => list.reduce((n, r) => n + Number(r[k] || 0), 0);
  const totals = (list: Position[]) => ({
    cv: sum(list, 'cv_submitted'), scr: sum(list, 'screen_selected'), int: sum(list, 'interviews_done'),
    sel: sum(list, 'selected'), rej: sum(list, 'rejected'),
  });
  const all = totals(rows);

  const exportCsv = () => {
    const head = ['AM', 'Status', 'Date Assigned', 'Priority', 'Difficulty', 'Client', 'SPOC', 'Position', 'Experience', 'Budget', 'Skills',
      `CVs Submitted (${days}d)`, `Screen Sel. (${days}d)`, `Interviews Done (${days}d)`, `Selected (${days}d)`, `Rejected (${days}d)`, 'Comment'];
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = rows.map(r => [r.am_name, r.status, r.date_assigned?.slice(0, 10), r.priority, r.difficulty, r.client_name,
      r.spoc_name || r.client_spoc_name, r.title, expText(r), budgetText(r), r.skills,
      r.cv_submitted, r.screen_selected, r.interviews_done, r.selected, r.rejected, r.tracker_comment].map(esc).join(','));
    const blob = new Blob(['﻿' + [head.map(esc).join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `open-positions-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };

  const amOptions = team.map(m => ({ value: m.id, label: m.name }));
  const th = 'px-2 py-2 text-left text-[11px] font-semibold text-gray-500 whitespace-nowrap';
  const num = 'px-2 py-1.5 text-center align-top tabular-nums';

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 border-b border-gray-200">
        <Link href="/requirements" className="px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-800 border-b-2 border-transparent -mb-px">All requirements</Link>
        <span className="px-4 py-2 text-sm font-semibold text-fx-700 border-b-2 border-fx-600 -mb-px">Open positions tracker</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search position, client, skill"
            className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm bg-white" />
        </div>
        <select value={amFilter} onChange={e => setAmFilter(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white" aria-label="Account manager">
          <option value="">All AMs</option>
          <option value="me">My positions</option>
          <option value="none">Unassigned</option>
          {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <select value={clientFilter} onChange={e => setClientFilter(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white" aria-label="Client">
          <option value="">All clients</option>
          {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white" aria-label="Status">
          <option value="Active">Open + On Hold</option>
          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          <option value="All">All statuses</option>
        </select>
        <select value={days} onChange={e => setDays(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white" aria-label="Activity period">
          <option value="7">Activity: last 7 days</option>
          <option value="14">Activity: last 14 days</option>
          <option value="30">Activity: last 30 days</option>
        </select>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={load} className="flex items-center gap-1.5 px-3 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg bg-white hover:bg-gray-50">
            <RefreshCw className={clsx('w-4 h-4', loading && 'animate-spin')} /> Refresh
          </button>
          <button onClick={exportCsv} disabled={!rows.length} className="flex items-center gap-1.5 px-3 py-2 text-sm text-white bg-fx-600 hover:bg-fx-700 disabled:opacity-50 rounded-lg">
            <Download className="w-4 h-4" /> Download Excel (CSV)
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-sm">
        {[['Positions', rows.length], ['CVs submitted', all.cv], ['Screen selects', all.scr], ['Interviews done', all.int], ['Selected', all.sel], ['Rejected', all.rej]].map(([l, v]) => (
          <div key={l as string} className="bg-white border border-gray-100 rounded-lg px-3 py-2">
            <span className="font-bold text-gray-900 tabular-nums">{v}</span> <span className="text-gray-500">{l}</span>
          </div>
        ))}
        <p className="self-center text-xs text-gray-400">Counts cover the last {days} days and update from candidate status changes.{canEdit && ' Click any cell to edit.'}</p>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}

      <div className="bg-white border border-gray-200 rounded-xl overflow-auto max-h-[calc(100vh-260px)]">
        <table className="w-full text-xs border-collapse">
          <thead className="sticky top-0 z-10 bg-gray-50 border-b border-gray-200">
            <tr>
              <th className={th}>AM</th><th className={th}>Status</th><th className={th}>Assigned</th><th className={th}>Priority</th>
              <th className={th}>Difficulty</th><th className={th}>Client</th><th className={th}>SPOC</th><th className={th}>Position</th>
              <th className={th}>Experience</th><th className={th}>Budget</th><th className={th}>Skills</th><th className={th}>JD</th>
              <th className={clsx(th, 'text-center bg-amber-50')}>CVs sub.</th><th className={clsx(th, 'text-center bg-amber-50')}>Screen sel.</th>
              <th className={clsx(th, 'text-center bg-amber-50')}>Interviews</th><th className={clsx(th, 'text-center bg-amber-50')}>Selected</th>
              <th className={clsx(th, 'text-center bg-amber-50')}>Rejected</th><th className={th}>Comment</th>
            </tr>
          </thead>
          <tbody>
            {loading && !rows.length ? (
              <tr><td colSpan={18} className="py-16 text-center text-gray-400">Loading positions…</td></tr>
            ) : !rows.length ? (
              <tr><td colSpan={18} className="py-16 text-center text-gray-500">No positions match these filters.</td></tr>
            ) : groups.map(([am, list]) => {
              const t = totals(list);
              return (
                <Fragment key={am}>
                  <tr className="bg-gray-50/70 border-y border-gray-200">
                    <td colSpan={12} className="px-2 py-1.5 font-semibold text-gray-700">{am} <span className="font-normal text-gray-400">· {list.length} position{list.length !== 1 && 's'}</span></td>
                    <td className={num}>{t.cv}</td><td className={num}>{t.scr}</td><td className={num}>{t.int}</td><td className={num}>{t.sel}</td><td className={num}>{t.rej}</td><td />
                  </tr>
                  {list.map(r => (
                    <tr key={r.id} className="border-b border-gray-100 hover:bg-gray-50/40">
                      <Cell canEdit={canEdit} type="select" value={r.am_id || ''} placeholder="Unassigned" options={amOptions} width="110px"
                        display={r.am_name || '—'} onSave={v => save(r.id, { am_id: v || null })()} />
                      <Cell canEdit={canEdit} type="select" value={r.status} options={STATUSES.map(s => ({ value: s, label: s }))} width="95px"
                        className={clsx('font-medium', statusTone[r.status])}
                        display={<span className={clsx('badge border', statusTone[r.status])}>{r.status}</span>} onSave={saveField(r.id, 'status')} />
                      <Cell canEdit={canEdit} type="date" value={r.date_assigned?.slice(0, 10) || ''} display={dateText(r.date_assigned)} width="90px"
                        onSave={saveField(r.id, 'date_assigned')} />
                      <Cell canEdit={canEdit} type="select" value={r.priority} options={PRIORITIES.map(p => ({ value: p, label: p }))} width="85px"
                        className={clsx('font-medium', priorityTone[r.priority])} display={<span className={priorityTone[r.priority]}>{r.priority}</span>}
                        onSave={saveField(r.id, 'priority')} />
                      <Cell canEdit={canEdit} type="select" value={r.difficulty || ''} placeholder="—" options={DIFFICULTIES.map(d => ({ value: d, label: d }))} width="60px"
                        display={r.difficulty || '—'} onSave={v => save(r.id, { difficulty: v || null })()} />
                      <td className="px-2 py-1.5 align-top font-medium text-gray-800 whitespace-nowrap">{r.client_name}</td>
                      {(spocs[r.client_id] || []).length ? (
                        <Cell canEdit={canEdit} type="select" value={r.spoc_id || ''} placeholder={r.client_spoc_name || '—'} width="110px"
                          options={(spocs[r.client_id] || []).map(s => ({ value: s.id, label: s.name }))}
                          display={r.spoc_name || r.client_spoc_name || '—'} onSave={v => save(r.id, { spoc_id: v || null })()} />
                      ) : <td className="px-2 py-1.5 align-top text-gray-600">{r.client_spoc_name || '—'}</td>}
                      <Cell canEdit={canEdit} value={r.title} width="170px" className="font-medium text-gray-900" onSave={saveField(r.id, 'title')} />
                      <RangeCell canEdit={canEdit} min={r.exp_min} max={r.exp_max} display={expText(r)} unit="yrs" width="90px"
                        onSave={(a, b) => save(r.id, { exp_min: a, exp_max: b })()} />
                      <td className="px-0 py-0 align-top" style={{ minWidth: '150px' }}>
                        <table className="w-full"><tbody><tr>
                          <RangeCell canEdit={canEdit} min={lpa(r.ctc_min)} max={lpa(r.ctc_max)} unit="LPA"
                            display={budgetText({ ...r, budget_note: null })} onSave={(a, b) => save(r.id, { ctc_min: a, ctc_max: b })()} />
                        </tr><tr>
                          <Cell canEdit={canEdit} value={r.budget_note || ''} placeholder={canEdit ? '+ note (bonus etc.)' : ''}
                            className="text-gray-500" onSave={saveField(r.id, 'budget_note')} />
                        </tr></tbody></table>
                      </td>
                      <Cell canEdit={canEdit} type="textarea" value={r.skills || ''} width="220px" className="text-gray-600" onSave={saveField(r.id, 'skills')} />
                      <td className="px-2 py-1.5 align-top whitespace-nowrap">
                        <Link href={`/requirements/${r.id}`} className="inline-flex items-center gap-1 text-fx-600 hover:underline">Open <ExternalLink className="w-3 h-3" /></Link>
                      </td>
                      <td className={num}>{r.cv_submitted || ''}</td>
                      <td className={num}>{r.screen_selected || ''}</td>
                      <td className={num}>{r.interviews_done || ''}</td>
                      <td className={clsx(num, Number(r.selected) > 0 && 'text-emerald-700 font-semibold')}>{r.selected || ''}</td>
                      <td className={num}>{r.rejected || ''}</td>
                      <Cell canEdit={canEdit} type="textarea" value={r.tracker_comment || ''} width="220px" placeholder={canEdit ? 'Add comment' : ''}
                        onSave={saveField(r.id, 'tracker_comment')} />
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getToken } from '@/lib/api';
import { BarChart3, Calendar, Users, FileText, Download, TrendingUp, Clock, Target, ChevronDown } from 'lucide-react';
import clsx from 'clsx';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

const lakh = (n: number) => {
  if (!n) return '₹0';
  if (n >= 100000) return `₹${(n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.?0+$/, '')}L`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
};
const pctOf = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().split('T')[0]; };

function PctChip({ v }: { v: number | null }) {
  if (v === null) return <span className="text-[10px] text-gray-300">no target</span>;
  return (
    <span className={clsx('px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums',
      v >= 100 ? 'bg-emerald-100 text-emerald-700' : v >= 60 ? 'bg-amber-100 text-amber-700' : 'bg-red-50 text-red-600')}>{v}%</span>
  );
}

function MiniBar({ v }: { v: number | null }) {
  const w = v === null ? 0 : Math.min(100, v);
  return (
    <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden mt-1">
      <div className={clsx('h-full rounded-full', (v ?? 0) >= 100 ? 'bg-emerald-500' : (v ?? 0) >= 60 ? 'bg-amber-400' : 'bg-red-400')} style={{ width: `${w}%` }} />
    </div>
  );
}

// Super Admin only: revenue and sourcing against target for every team member.
function TargetDashboard({ days }: { days: number }) {
  const [team, setTeam] = useState<any>(null);
  const [monthly, setMonthly] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    const h = { Authorization: `Bearer ${getToken()}` };
    setErr('');
    Promise.all([
      fetch(`${API}/api/performance/team?days=${days}`, { headers: h }).then(r => r.ok ? r.json() : Promise.reject(r.status)),
      fetch(`${API}/api/performance/monthly`, { headers: h }).then(r => r.ok ? r.json() : Promise.reject(r.status)),
    ]).then(([t, m]) => { setTeam(t); setMonthly(m); }).catch(() => setErr('Could not load targets. Only Super Admins can see this report.'));
  }, [days]);

  if (err) return <div className="bg-white rounded-xl border p-6 text-sm text-red-600">{err}</div>;
  if (!team || !monthly) return <div className="flex justify-center py-16"><div className="w-8 h-8 border-2 border-fx-600 border-t-transparent rounded-full animate-spin" /></div>;

  const people = team.team;   // everyone, including Super Admins, so no revenue is missed
  const sourcers = people.filter((m: any) => m.role !== 'Super Admin');
  const sum = (k: string) => people.reduce((s: number, m: any) => s + (m[k] || 0), 0);
  const cvTarget = team.cv_target;
  const totals = [
    { label: team.month.label, a: sum('month_achieved'), t: sum('month_target') },
    { label: team.quarter.label, a: sum('quarter_achieved'), t: sum('quarter_target') },
    { label: `${team.fy.label} so far`, a: sum('ytd_achieved'), t: sum('ytd_target') },
  ];
  const cvSum = sum('sourced'), cvTeamTarget = cvTarget * sourcers.length;   // CV target applies to sourcers only
  const rows = [...people].sort((a: any, b: any) => ((pctOf(b.ytd_achieved, b.ytd_target) ?? -1) - (pctOf(a.ytd_achieved, a.ytd_target) ?? -1)) || (b.ytd_achieved - a.ytd_achieved));
  const months = monthly.months.filter((mo: any) => mo.key <= monthly.month_key);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {totals.map(t => {
          const p = pctOf(t.a, t.t);
          return (
            <div key={t.label} className="bg-white rounded-xl border border-gray-100 p-4">
              <p className="text-[10px] uppercase font-semibold text-gray-400">Team revenue · {t.label}</p>
              <p className="mt-1 text-xl font-bold text-gray-900 tabular-nums">{lakh(t.a)}<span className="text-xs font-medium text-gray-400"> / {lakh(t.t)}</span></p>
              <div className="flex items-center gap-2"><div className="flex-1"><MiniBar v={p} /></div><PctChip v={p} /></div>
            </div>
          );
        })}
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <p className="text-[10px] uppercase font-semibold text-gray-400">CVs sourced · last {days} days</p>
          <p className="mt-1 text-xl font-bold text-gray-900 tabular-nums">{cvSum}<span className="text-xs font-medium text-gray-400"> / {cvTeamTarget}</span></p>
          <div className="flex items-center gap-2"><div className="flex-1"><MiniBar v={pctOf(cvSum, cvTeamTarget)} /></div><PctChip v={pctOf(cvSum, cvTeamTarget)} /></div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="px-4 pt-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-gray-900">Target vs performance by team member</h3>
          <span className="text-[11px] text-gray-400">Sorted by {team.fy.label} achievement · CV target {cvTarget} for {days} days (42 a week)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[860px]">
            <thead>
              <tr className="bg-gray-50 border-y border-gray-100 mt-3">
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Team Member</th>
                <th className="text-left px-3 py-3 font-semibold text-gray-600">CVs ({days}d)</th>
                <th className="text-center px-3 py-3 font-semibold text-gray-600">Interviews</th>
                <th className="text-left px-3 py-3 font-semibold text-gray-600">{team.month.label}</th>
                <th className="text-left px-3 py-3 font-semibold text-gray-600">{team.quarter.label}</th>
                <th className="text-left px-3 py-3 font-semibold text-gray-600">{team.fy.label} so far</th>
                <th className="text-right px-4 py-3 font-semibold text-gray-600">Gap to FY so far</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m: any) => {
                const cell = (a: number, t: number) => {
                  const p = pctOf(a, t);
                  return (
                    <td className="px-3 py-3 w-40">
                      <div className="flex items-center justify-between gap-2"><span className="tabular-nums font-medium text-gray-900">{lakh(a)}<span className="text-gray-400 font-normal"> / {lakh(t)}</span></span><PctChip v={p} /></div>
                      <MiniBar v={p} />
                    </td>
                  );
                };
                const isSA = m.role === 'Super Admin';
                const cvp = isSA ? null : pctOf(m.sourced, cvTarget);
                const gap = Math.max(0, m.ytd_target - m.ytd_achieved);
                return (
                  <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-3"><p className="font-medium text-gray-900">{m.name}</p><p className="text-[10px] text-gray-400">{m.designation || m.role}</p></td>
                    <td className="px-3 py-3 w-32">
                      <div className="flex items-center justify-between gap-2"><span className="tabular-nums font-medium">{m.sourced}{!isSA && <span className="text-gray-400 font-normal"> / {cvTarget}</span>}</span>{!isSA && <PctChip v={cvp} />}</div>
                      <MiniBar v={cvp} />
                    </td>
                    <td className="px-3 py-3 text-center tabular-nums">{m.interviews}</td>
                    {cell(m.month_achieved, m.month_target)}
                    {cell(m.quarter_achieved, m.quarter_target)}
                    {cell(m.ytd_achieved, m.ytd_target)}
                    <td className="px-4 py-3 text-right tabular-nums">{m.ytd_target ? (gap ? <span className="text-red-600 font-semibold">{lakh(gap)}</span> : <span className="text-emerald-600 font-semibold">Ahead ✓</span>) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-gray-900">Month by month: revenue against each month&apos;s target</h3>
          <div className="flex items-center gap-3 text-[10px] text-gray-500">
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-200" />100%+</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-200" />60–99%</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-100" />1–59%</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-gray-100" />Nil</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="text-xs min-w-max">
            <thead>
              <tr className="text-gray-500">
                <th className="text-left pr-4 py-2 font-semibold">Team Member</th>
                {months.map((mo: any) => <th key={mo.key} className="px-1 py-2 font-semibold text-center w-16">{mo.label}</th>)}
                <th className="pl-3 py-2 font-semibold text-left">{monthly.fy.label} so far</th>
              </tr>
            </thead>
            <tbody>
              {[...monthly.members].sort((x: any, y: any) => (y.ytd_achieved - x.ytd_achieved) || x.name.localeCompare(y.name)).map((m: any) => (
                <tr key={m.id}>
                  <td className="pr-4 py-1 font-medium text-gray-900 whitespace-nowrap">{m.name}</td>
                  {months.map((mo: any) => {
                    const c = m.months.find((x: any) => x.key === mo.key) || { achieved: 0, target: 0 };
                    const p = pctOf(c.achieved, c.target);
                    return (
                      <td key={mo.key} className="px-1 py-1">
                        <div title={`${mo.label}: ${lakh(c.achieved)} of ${lakh(c.target)}`}
                          className={clsx('w-16 rounded-md py-1.5 text-center tabular-nums',
                            !c.achieved ? 'bg-gray-100 text-gray-400' : p === null ? 'bg-sky-100 text-sky-800' : p >= 100 ? 'bg-emerald-200 text-emerald-900 font-semibold' : p >= 60 ? 'bg-amber-200 text-amber-900' : 'bg-red-100 text-red-800')}>
                          {c.achieved ? (c.achieved / 100000).toFixed(1) : '–'}
                        </div>
                      </td>
                    );
                  })}
                  <td className="pl-3 py-1 whitespace-nowrap tabular-nums"><span className="font-semibold">{lakh(m.ytd_achieved)}</span><span className="text-gray-400"> / {lakh(m.ytd_target)}</span> <PctChip v={pctOf(m.ytd_achieved, m.ytd_target)} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-200">
                <td className="pr-4 pt-2 pb-1 font-bold text-gray-900 whitespace-nowrap">Team total</td>
                {months.map((mo: any) => {
                  let a = 0, t = 0;
                  for (const m of monthly.members) { const c = m.months.find((x: any) => x.key === mo.key); if (c) { a += c.achieved; t += c.target; } }
                  const p = pctOf(a, t);
                  return (
                    <td key={mo.key} className="px-1 pt-2 pb-1">
                      <div title={`${mo.label}: ${lakh(a)} of ${lakh(t)}`}
                        className={clsx('w-16 rounded-md py-1 text-center tabular-nums font-bold ring-1 ring-inset ring-black/5',
                          !a ? 'bg-gray-100 text-gray-400' : p === null ? 'bg-sky-100 text-sky-800' : p >= 100 ? 'bg-emerald-200 text-emerald-900' : p >= 60 ? 'bg-amber-200 text-amber-900' : 'bg-red-100 text-red-800')}>
                        {a ? (a / 100000).toFixed(1) : '–'}
                        <span className="block text-[9px] font-medium opacity-70">of {(t / 100000).toFixed(1)}</span>
                      </div>
                    </td>
                  );
                })}
                <td className="pl-3 pt-2 pb-1 whitespace-nowrap tabular-nums">
                  {(() => {
                    const a = monthly.members.reduce((s: number, m: any) => s + m.ytd_achieved, 0);
                    const t = monthly.members.reduce((s: number, m: any) => s + m.ytd_target, 0);
                    return <><span className="font-bold">{lakh(a)}</span><span className="text-gray-400"> / {lakh(t)}</span> <PctChip v={pctOf(a, t)} /></>;
                  })()}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-gray-400">Figures in ₹ lakh. Monthly figures and targets are edited in My Performance → Monthly revenue.</p>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const { isRole } = useAuth();
  const isSuperAdmin = isRole('Super Admin');
  const [activeTab, setActiveTab] = useState('performance');
  const [preset, setPreset] = useState<number | null>(30);
  const [dateFrom, setDateFrom] = useState(() => daysAgo(30));
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().split('T')[0]);
  const applyPreset = (n: number) => { setPreset(n); setDateFrom(daysAgo(n)); setDateTo(new Date().toISOString().split('T')[0]); };
  const [loading, setLoading] = useState(true);

  // Data
  const [performance, setPerformance] = useState<any[]>([]);
  const [conversion, setConversion] = useState<any>(null);
  const [tat, setTat] = useState<any>(null);

  const headers = () => ({ Authorization: `Bearer ${getToken()}`, 'Content-Type': 'application/json' });

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
      const [pRes, cRes, tRes] = await Promise.all([
        fetch(`${API}/api/reports/team-performance?${params}`, { headers: headers() }),
        fetch(`${API}/api/reports/conversion-rates?${params}`, { headers: headers() }),
        fetch(`${API}/api/reports/tat?${params}`, { headers: headers() }),
      ]);
      const [pData, cData, tData] = await Promise.all([pRes.json(), cRes.json(), tRes.json()]);
      setPerformance(pData.performance || []);
      setConversion(cData);
      setTat(tData);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [dateFrom, dateTo]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const exportCSV = async (type: string) => {
    const params = new URLSearchParams({ type, date_from: dateFrom, date_to: dateTo });
    const res = await fetch(`${API}/api/reports/export?${params}`, { headers: headers() });
    if (res.headers.get('content-type')?.includes('csv')) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `${type}-${dateTo}.csv`; a.click();
    } else {
      const data = await res.json();
      alert(data.message || data.error || 'No data to export');
    }
  };

  const tabs = [
    { id: 'performance', label: 'Team Performance', icon: Users },
    { id: 'conversion', label: 'Conversion & Rejection', icon: Target },
    { id: 'tat', label: 'TAT Analysis', icon: Clock },
    ...(isSuperAdmin ? [{ id: 'targets', label: 'Target vs Performance', icon: TrendingUp }] : []),
  ];

  const funnelRate = (num: number, den: number) => den > 0 ? ((num / den) * 100).toFixed(1) + '%' : '—';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Reports</h1>
          <p className="text-xs text-gray-400">Analytics & team performance</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg bg-gray-100 p-0.5" role="group" aria-label="Quick date range">
            {[7, 30, 90].map(n => (
              <button key={n} onClick={() => applyPreset(n)} aria-pressed={preset === n}
                className={clsx('px-3 py-1 rounded-md text-xs font-medium transition-colors', preset === n ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700')}>
                {n} days
              </button>
            ))}
          </div>
          {activeTab !== 'targets' && (
            <div className="flex items-center gap-2">
              <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPreset(null); }} className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs" aria-label="From date" />
              <span className="text-xs text-gray-400">to</span>
              <input type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); setPreset(null); }} className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs" aria-label="To date" />
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 bg-gray-100 rounded-lg p-1 w-fit max-w-full">
        {tabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={clsx('px-4 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5',
                activeTab === tab.id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700')}>
              <Icon className="w-3.5 h-3.5" />{tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'targets' && isSuperAdmin ? (
        <TargetDashboard days={preset || 30} />
      ) : loading ? (
        <div className="flex justify-center py-16"><div className="w-8 h-8 border-2 border-fx-600 border-t-transparent rounded-full animate-spin" /></div>
      ) : (
        <>
          {/* ===== TEAM PERFORMANCE ===== */}
          {activeTab === 'performance' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button onClick={() => exportCSV('team-performance')} className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium">
                  <Download className="w-3.5 h-3.5" /> Export Excel
                </button>
              </div>
              {performance.length === 0 ? (
                <div className="bg-white rounded-xl border p-10 text-center text-gray-400 text-sm">No data for selected period</div>
              ) : (
                <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          <th className="text-left px-4 py-3 font-semibold text-gray-600">Team Member</th>
                          <th className="text-left px-3 py-3 font-semibold text-gray-600">Role</th>
                          <th className="text-center px-3 py-3 font-semibold text-gray-600">Sourced</th>
                          <th className="text-center px-3 py-3 font-semibold text-blue-600">AM Review</th>
                          <th className="text-center px-3 py-3 font-semibold text-purple-600">Submitted</th>
                          <th className="text-center px-3 py-3 font-semibold text-amber-600">Interview</th>
                          <th className="text-center px-3 py-3 font-semibold text-teal-600">Offered</th>
                          <th className="text-center px-3 py-3 font-semibold text-green-600">Joined</th>
                          <th className="text-center px-3 py-3 font-semibold text-red-600">Rejected</th>
                          <th className="text-center px-3 py-3 font-semibold text-gray-600">Conversion</th>
                        </tr>
                      </thead>
                      <tbody>
                        {performance.map((m: any) => {
                          const conv = m.total_sourced > 0 ? ((parseInt(m.joined) / parseInt(m.total_sourced)) * 100).toFixed(1) : '0';
                          return (
                            <tr key={m.id} className="border-b border-gray-50 hover:bg-gray-50">
                              <td className="px-4 py-3 font-medium text-gray-900">{m.name}</td>
                              <td className="px-3 py-3 text-gray-500">{m.role === 'Account Manager' ? 'AM' : m.role}</td>
                              <td className="px-3 py-3 text-center font-bold">{m.total_sourced}</td>
                              <td className="px-3 py-3 text-center text-blue-700">{m.am_review_select}</td>
                              <td className="px-3 py-3 text-center text-purple-700">{m.client_review}</td>
                              <td className="px-3 py-3 text-center text-amber-700">{m.interviews}</td>
                              <td className="px-3 py-3 text-center text-teal-700">{m.offered}</td>
                              <td className="px-3 py-3 text-center text-green-700 font-bold">{m.joined}</td>
                              <td className="px-3 py-3 text-center text-red-600">{m.rejected}</td>
                              <td className="px-3 py-3 text-center">
                                <span className={clsx('px-2 py-0.5 rounded-full text-[10px] font-bold',
                                  parseFloat(conv) >= 10 ? 'bg-green-100 text-green-700' : parseFloat(conv) > 0 ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-500')}>
                                  {conv}%
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ===== CONVERSION & REJECTION ===== */}
          {activeTab === 'conversion' && conversion && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button onClick={() => exportCSV('pipeline')} className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium">
                  <Download className="w-3.5 h-3.5" /> Export Pipeline Data
                </button>
              </div>

              {/* Funnel */}
              <div className="bg-white rounded-xl border border-gray-100 p-5">
                <h3 className="text-sm font-semibold text-gray-900 mb-4">Conversion Funnel</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: 'Total Sourced', value: conversion.funnel?.total || 0, color: 'text-gray-900' },
                    { label: 'Submitted', value: conversion.funnel?.submitted || 0, rate: funnelRate(conversion.funnel?.submitted, conversion.funnel?.total), color: 'text-purple-700' },
                    { label: 'Interviewed', value: conversion.funnel?.interviewed || 0, rate: funnelRate(conversion.funnel?.interviewed, conversion.funnel?.submitted), color: 'text-amber-700' },
                    { label: 'Offered', value: conversion.funnel?.offered || 0, rate: funnelRate(conversion.funnel?.offered, conversion.funnel?.interviewed), color: 'text-teal-700' },
                    { label: 'Joined', value: conversion.funnel?.joined || 0, rate: funnelRate(conversion.funnel?.joined, conversion.funnel?.offered), color: 'text-green-700' },
                    { label: 'Rejected', value: conversion.funnel?.rejected || 0, rate: funnelRate(conversion.funnel?.rejected, conversion.funnel?.total), color: 'text-red-600' },
                    { label: 'Dropped', value: conversion.funnel?.dropped || 0, rate: funnelRate(conversion.funnel?.dropped, conversion.funnel?.total), color: 'text-pink-600' },
                    { label: 'Overall Success', value: '', rate: funnelRate(conversion.funnel?.joined, conversion.funnel?.total), color: 'text-green-700' },
                  ].map((item, i) => (
                    <div key={i} className="p-3 bg-gray-50 rounded-lg text-center">
                      <p className="text-[10px] text-gray-400 uppercase font-semibold">{item.label}</p>
                      <p className={clsx('text-xl font-bold', item.color)}>{item.value}</p>
                      {item.rate && <p className="text-xs text-gray-500">{item.rate}</p>}
                    </div>
                  ))}
                </div>
              </div>

              {/* Rejection Reasons */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white rounded-xl border border-gray-100 p-5">
                  <h3 className="text-sm font-semibold text-gray-900 mb-3">Rejection Reasons</h3>
                  {(conversion.reject_reasons || []).length === 0 ? <p className="text-xs text-gray-400">No rejections</p> : (
                    <div className="space-y-2">
                      {conversion.reject_reasons.map((r: any, i: number) => (
                        <div key={i} className="flex items-center justify-between">
                          <span className="text-xs text-gray-700">{r.reject_reason}</span>
                          <span className="text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">{r.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="bg-white rounded-xl border border-gray-100 p-5">
                  <h3 className="text-sm font-semibold text-gray-900 mb-3">Drop Reasons</h3>
                  {(conversion.drop_reasons || []).length === 0 ? <p className="text-xs text-gray-400">No drops</p> : (
                    <div className="space-y-2">
                      {conversion.drop_reasons.map((r: any, i: number) => (
                        <div key={i} className="flex items-center justify-between">
                          <span className="text-xs text-gray-700">{r.drop_reason}</span>
                          <span className="text-xs font-bold text-pink-600 bg-pink-50 px-2 py-0.5 rounded-full">{r.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Client Conversion */}
              <div className="bg-white rounded-xl border border-gray-100 p-5">
                <h3 className="text-sm font-semibold text-gray-900 mb-3">Client-wise Conversion</h3>
                {(conversion.client_conversion || []).length === 0 ? <p className="text-xs text-gray-400">No data</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead><tr className="border-b border-gray-100">
                        <th className="text-left py-2 text-gray-400">Client</th>
                        <th className="text-center py-2 text-gray-400">Total</th>
                        <th className="text-center py-2 text-gray-400">Offered</th>
                        <th className="text-center py-2 text-gray-400">Joined</th>
                        <th className="text-center py-2 text-gray-400">Rejected</th>
                        <th className="text-center py-2 text-gray-400">Success Rate</th>
                      </tr></thead>
                      <tbody>
                        {conversion.client_conversion.map((c: any, i: number) => (
                          <tr key={i} className="border-b border-gray-50">
                            <td className="py-2 font-medium text-gray-900">{c.client_name}</td>
                            <td className="py-2 text-center">{c.total}</td>
                            <td className="py-2 text-center text-teal-600">{c.offered}</td>
                            <td className="py-2 text-center text-green-600 font-bold">{c.joined}</td>
                            <td className="py-2 text-center text-red-500">{c.rejected}</td>
                            <td className="py-2 text-center">{funnelRate(parseInt(c.joined), parseInt(c.total))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===== TAT ANALYSIS ===== */}
          {activeTab === 'tat' && tat && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-gray-100 p-5">
                <h3 className="text-sm font-semibold text-gray-900 mb-4">Average Turnaround Time (Days)</h3>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  {[
                    { label: 'CV Upload → Submitted', value: tat.sourced_to_submitted, color: 'text-purple-700', bg: 'bg-purple-50' },
                    { label: 'Submitted → Interview', value: tat.submitted_to_interview, color: 'text-amber-700', bg: 'bg-amber-50' },
                    { label: 'Interview → Offer', value: tat.interview_to_offer, color: 'text-teal-700', bg: 'bg-teal-50' },
                    { label: 'Offer → Joined', value: tat.offer_to_joined, color: 'text-green-700', bg: 'bg-green-50' },
                    { label: 'Full Cycle', value: tat.full_cycle, color: 'text-fx-700', bg: 'bg-fx-50' },
                  ].map((item, i) => (
                    <div key={i} className={clsx('p-4 rounded-xl text-center', item.bg)}>
                      <p className="text-[10px] text-gray-500 uppercase font-semibold mb-1">{item.label}</p>
                      <p className={clsx('text-2xl font-bold', item.color)}>
                        {item.value !== null ? item.value : '—'}
                      </p>
                      {item.value !== null && <p className="text-[10px] text-gray-400">days avg</p>}
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 p-5">
                <p className="text-xs text-gray-500">TAT is calculated from status change timestamps in your pipeline history. The more candidates move through stages, the more accurate these numbers become.</p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

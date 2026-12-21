'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Trash2, Settings2 } from 'lucide-react';
import { apiFetch, getSocketConfig } from '@/lib/api';

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export default function CalendarView({ currentUser }: { currentUser: any }) {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [data, setData] = useState<any>(null);
  const [satMode, setSatMode] = useState('ALTERNATING_SAT');
  const [satAnchor, setSatAnchor] = useState('2026-12-26');
  const [hDate, setHDate] = useState(now.toISOString().slice(0, 10));
  const [hEndDate, setHEndDate] = useState('');
  const [hName, setHName] = useState('');
  const [hType, setHType] = useState('HOLIDAY');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const isHrOrAdmin = ['HR', 'SUPER_ADMIN'].includes(currentUser.role);

  const load = async () => {
    try {
      const res = await apiFetch(`/api/hr/calendar?month=${month}&year=${year}`);
      setData(res);
      if (res.rule) {
        setSatMode(res.rule.saturdayMode);
        setSatAnchor(res.rule.saturdayAnchor);
      }
    } catch (e: any) {
      setErr(e.message || 'Không thể tải lịch công ty');
    }
  };

  useEffect(() => {
    load();
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socket.on('calendar_updated', load);
    socket.on('hr_request_updated', load);
    return () => {
      socket.disconnect();
    };
  }, [month, year]);

  const saveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiFetch('/api/hr/calendar/schedule-rule', {
        method: 'POST',
        body: JSON.stringify({ saturdayMode: satMode, saturdayAnchor: satAnchor }),
      });
      setMsg('Đã cập nhật quy tắc làm việc Thứ 7 cho toàn công ty!');
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiFetch('/api/hr/calendar/holidays', {
        method: 'POST',
        body: JSON.stringify({
          date: hDate,
          endDate: hEndDate || undefined,
          name: hName,
          type: hType,
          isPaid: true,
        }),
      });
      setHName('');
      setHEndDate('');
      setMsg('Đã thêm ngày nghỉ / sự kiện công ty!');
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const removeHoliday = async (id: string) => {
    if (!confirm('Xóa ngày nghỉ lễ này khỏi lịch công ty?')) return;
    await apiFetch(`/api/hr/calendar/holidays/${id}`, { method: 'DELETE' });
    load();
  };

  const prevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const days = data?.days || [];
  // Convert JS getDay() (0=Sun..6=Sat) to Monday-first offset (0=Mon..6=Sun)
  const firstOffset = days.length > 0 ? (days[0].dayOfWeek + 6) % 7 : 0;
  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          {err}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
        {/* Main Monthly Calendar Grid */}
        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CalendarDays className="w-5 h-5 text-blue-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Lịch Làm Việc & Ngày Nghỉ Toàn Công Ty — Tháng {month}/{year}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {satMode === 'ALTERNATING_SAT'
                    ? 'Chế độ: Thứ 7 làm 1 tuần, nghỉ 1 tuần luân phiên'
                    : satMode === 'EVERY_SAT_OFF'
                    ? 'Chế độ: Nghỉ toàn bộ Thứ 7 & Chủ nhật'
                    : 'Chế độ: Làm việc tất cả các ngày Thứ 7'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={prevMonth}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold text-slate-800 min-w-24 text-center tabular-nums">
                Tháng {month}/{year}
              </span>
              <button
                onClick={nextMonth}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Legend */}
          <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-4 text-[11px] text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-100 border border-blue-300" /> T7 Làm việc
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-slate-200 border border-slate-300" /> T7 Nghỉ / CN
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-red-100 border border-red-300" /> Lễ / Nghỉ toàn công ty
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-300" /> Nhân sự nghỉ phép
            </span>
          </div>

          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-2 text-center text-[11px] font-bold text-slate-500">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {Array.from({ length: firstOffset }).map((_, i) => (
              <div key={`empty-${i}`} className="min-h-14 md:min-h-24 border-b border-r border-slate-100 bg-slate-50/40" />
            ))}
            {days.map((d: any) => {
              const dayNum = Number(d.date.slice(8, 10));
              const isToday = d.date === todayStr;
              const bgClass = d.holiday
                ? 'bg-red-50/70'
                : !d.isWorkDay
                ? 'bg-slate-100/80'
                : 'bg-white';
              return (
                <div
                  key={d.date}
                  className={`min-h-14 md:min-h-24 p-1 md:p-2 border-b border-r border-slate-100 flex flex-col gap-0.5 md:gap-1 ${bgClass} ${
                    isToday ? 'ring-2 ring-inset ring-blue-500' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] md:text-xs font-bold tabular-nums ${
                        isToday
                          ? 'px-1.5 py-0.5 rounded bg-blue-600 text-white'
                          : d.holiday || d.isSunday
                          ? 'text-red-600'
                          : 'text-slate-700'
                      }`}
                    >
                      {dayNum}
                    </span>
                    {d.isSaturday && !d.holiday && (
                      <span
                        className={`hidden sm:inline-block px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          d.isWorkingSaturday
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {d.isWorkingSaturday ? 'T7 Làm' : 'T7 Nghỉ'}
                      </span>
                    )}
                  </div>

                  {/* Mobile compact dots */}
                  <div className="flex sm:hidden flex-wrap gap-0.5 mt-0.5">
                    {d.isSaturday && !d.holiday && (
                      <span className={`w-1.5 h-1.5 rounded-full ${d.isWorkingSaturday ? 'bg-blue-500' : 'bg-slate-400'}`} />
                    )}
                    {d.holiday && <span className="w-1.5 h-1.5 rounded-full bg-red-500" />}
                    {d.leaves?.length > 0 && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                  </div>

                  {d.holiday && (
                    <div className="hidden sm:block px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-semibold truncate" title={d.holiday.name}>
                      {d.holiday.name}
                    </div>
                  )}

                  {d.leaves?.slice(0, 2).map((l: any) => (
                    <div
                      key={l.id}
                      className="hidden sm:block px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-medium truncate"
                      title={`${l.fullName} (${l.category})`}
                    >
                      {l.fullName}
                    </div>
                  ))}
                  {d.leaves?.length > 2 && (
                    <div className="hidden sm:block text-[10px] text-slate-500 font-semibold">
                      +{d.leaves.length - 2} người khác
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Side Panel: HR Config + Holiday List */}
        <div className="space-y-4">
          {isHrOrAdmin && (
            <>
              <form onSubmit={saveRule} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
                <div className="flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-blue-600" />
                  <h4 className="text-xs font-bold text-slate-900 uppercase">Quy Tắc Làm Việc Thứ 7</h4>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Chế độ Thứ 7</label>
                  <select
                    value={satMode}
                    onChange={(e) => setSatMode(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-semibold"
                  >
                    <option value="ALTERNATING_SAT">Thứ 7 làm 1 tuần, nghỉ 1 tuần (Luân phiên)</option>
                    <option value="EVERY_SAT_OFF">Nghỉ toàn bộ Thứ 7</option>
                    <option value="EVERY_SAT_WORK">Làm việc tất cả Thứ 7</option>
                  </select>
                </div>
                {satMode === 'ALTERNATING_SAT' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Chọn 1 ngày Thứ 7 LÀM VIỆC làm mốc
                    </label>
                    <input
                      type="date"
                      value={satAnchor}
                      onChange={(e) => setSatAnchor(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs tabular-nums"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      Hệ thống tự tính chu kỳ 14 ngày: tuần mốc đi làm, tuần kế tiếp tự động nghỉ.
                    </p>
                  </div>
                )}
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  Lưu quy tắc Thứ 7
                </button>
              </form>

              <form onSubmit={addHoliday} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
                <div className="flex items-center gap-2">
                  <Plus className="w-4 h-4 text-emerald-600" />
                  <h4 className="text-xs font-bold text-slate-900 uppercase">Thêm Ngày Lễ / Nghỉ Công Ty</h4>
                </div>
                <input
                  type="text"
                  required
                  value={hName}
                  onChange={(e) => setHName(e.target.value)}
                  placeholder="Tên ngày lễ (VD: Tết Dương Lịch 2027)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Từ ngày</label>
                    <input
                      type="date"
                      required
                      value={hDate}
                      onChange={(e) => setHDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Đến ngày (nếu nhiều ngày)</label>
                    <input
                      type="date"
                      value={hEndDate}
                      onChange={(e) => setHEndDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs tabular-nums"
                    />
                  </div>
                </div>
                <select
                  value={hType}
                  onChange={(e) => setHType(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="HOLIDAY">Nghỉ lễ có lương toàn công ty</option>
                  <option value="COMPANY_OFF">Nghỉ sự kiện / Team Building</option>
                  <option value="WORK_OVERRIDE">Ngày làm bù đặc biệt</option>
                </select>
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Thêm vào Lịch Công Ty
                </button>
              </form>
            </>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-xs">
            <h4 className="text-xs font-bold text-slate-900 uppercase">Danh Sách Ngày Lễ Đã Cài Đặt</h4>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {(!data?.holidays || data.holidays.length === 0) ? (
                <p className="text-xs text-slate-400">Chưa có ngày lễ nào được thêm.</p>
              ) : (
                data.holidays.map((h: any) => (
                  <div key={h.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{h.name}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {h.date}{h.endDate ? ` → ${h.endDate}` : ''}
                      </div>
                    </div>
                    {isHrOrAdmin && (
                      <button
                        onClick={() => removeHoliday(h.id)}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

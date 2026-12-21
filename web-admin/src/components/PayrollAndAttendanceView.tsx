'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Download, Lock, CheckCircle2 } from 'lucide-react';
import { apiFetch, getApiBase, getSocketConfig } from '@/lib/api';

export default function PayrollAndAttendanceView({ currentUser }: { currentUser: any }) {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [logs, setLogs] = useState<any[]>([]);
  const [summary, setSummary] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const isHrOrLeader = ['HR', 'LEADER', 'SUPER_ADMIN'].includes(currentUser.role);
  const isHrOrAdmin = ['HR', 'SUPER_ADMIN'].includes(currentUser.role);

  const load = async () => {
    try {
      setErr('');
      const l = await apiFetch(`/api/attendance/logs?month=${month}&year=${year}`);
      setLogs(l);
      if (isHrOrLeader) {
        const s = await apiFetch(`/api/hr/payroll/summary?month=${month}&year=${year}`);
        setSummary(s);
      }
    } catch (e: any) {
      setErr(e.message || 'Không thể tải dữ liệu chấm công');
    }
  };

  useEffect(() => {
    load();
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socket.on('attendance_updated', () => load());
    socket.on('hr_request_updated', () => load());
    return () => {
      socket.disconnect();
    };
  }, [month, year]);

  const handleExport = async () => {
    try {
      setErr('');
      const token = localStorage.getItem('lan_hr_token');
      const res = await fetch(
        `${getApiBase()}/api/hr/payroll/export?month=${month}&year=${year}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
        throw new Error(errData.message || 'Xuất file thất bại');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BangCong_${month}_${year}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setErr(e.message || 'Không thể xuất file Excel');
    }
  };

  const handleLock = async () => {
    if (!confirm(`Xác nhận chốt công tháng ${month}/${year}? Sau khi chốt, bảng công sẽ bị khóa chỉnh sửa.`)) return;
    try {
      setErr('');
      setMsg('');
      await apiFetch('/api/hr/payroll/lock', {
        method: 'POST',
        body: JSON.stringify({ month, year }),
      });
      setMsg(`Đã chốt số bảng công tháng ${month}/${year}!`);
    } catch (e: any) {
      setMsg('');
      setErr(e.message || 'Không thể chốt công tháng');
    }
  };

  const handleCheckout = async () => {
    try {
      setErr('');
      setMsg('');
      const res = await apiFetch('/api/attendance/checkout', { method: 'POST' });
      const outStr = res?.checkOutAt
        ? new Date(res.checkOutAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        : new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      setMsg(`Đã Check-out thành công lúc ${outStr}!`);
      load();
    } catch (e: any) {
      setMsg('');
      setErr(e.message || 'Không thể Check-out');
    }
  };

  const handleConfirmAutoCheckout = async (logId: string) => {
    try {
      setErr('');
      setMsg('');
      await apiFetch(`/api/attendance/logs/${logId}/confirm`, { method: 'POST' });
      setMsg('Đã xác nhận giờ Checkout!');
      load();
    } catch (e: any) {
      setMsg('');
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-semibold"
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                Tháng {m}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-semibold"
          >
            {[2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCheckout}
            className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
          >
            Check-out Ra Về
          </button>
          {isHrOrAdmin && (
            <>
              <button
                onClick={handleLock}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                Chốt công tháng
              </button>
              <button
                onClick={handleExport}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Xuất Excel tính lương
              </button>
            </>
          )}
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
          {err}
        </div>
      )}

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {msg}
        </div>
      )}

      {isHrOrLeader && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">
              Bảng Tổng Hợp Công Tính Lương (Tháng {month}/{year})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Mã NV</th>
                  <th className="px-4 py-2.5">Họ và tên</th>
                  <th className="px-4 py-2.5">Nhóm / Phòng</th>
                  <th className="px-4 py-2.5">Ngày đi làm</th>
                  <th className="px-4 py-2.5">Nghỉ có phép</th>
                  <th className="px-4 py-2.5">Nghỉ không phép</th>
                  <th className="px-4 py-2.5">Tổng công lương</th>
                  <th className="px-4 py-2.5">Phút đi muộn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {summary.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      Chưa có dữ liệu bảng công trong tháng {month}/{year}.
                    </td>
                  </tr>
                ) : (
                  summary.map((r) => (
                    <tr key={r.userId} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-slate-500">{r.employeeCode}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{r.fullName}</td>
                      <td className="px-4 py-2.5 text-slate-600">{r.department}</td>
                      <td className="px-4 py-2.5">{r.workDays}</td>
                      <td className="px-4 py-2.5 text-blue-700">{r.paidLeaveDays}</td>
                      <td className="px-4 py-2.5 text-red-600">{r.unpaidLeaveDays}</td>
                      <td className="px-4 py-2.5 font-bold text-emerald-700">{r.totalPaidDays}</td>
                      <td className="px-4 py-2.5 text-amber-700">{r.lateMinutes}p</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Chi Tiết Chấm Công Hàng Ngày</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Ngày</th>
                <th className="px-4 py-2.5">Nhân viên</th>
                <th className="px-4 py-2.5">Giờ vào</th>
                <th className="px-4 py-2.5">Giờ ra</th>
                <th className="px-4 py-2.5">Nguồn</th>
                <th className="px-4 py-2.5">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Chưa có nhật ký chấm công trong tháng {month}/{year}.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium">{l.date}</td>
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{l.user?.fullName}</td>
                  <td className="px-4 py-2.5">
                    {l.checkInAt
                      ? new Date(l.checkInAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                      : '-'}
                  </td>
                  <td className="px-4 py-2.5">
                    {l.checkOutAt
                      ? new Date(l.checkOutAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                      : '-'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{l.source}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        l.status === 'LATE'
                          ? 'bg-amber-100 text-amber-800'
                          : l.status === 'ABSENT'
                          ? 'bg-red-100 text-red-700'
                          : l.status === 'LEAVE'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {l.status === 'LATE'
                        ? `Muộn ${l.lateMinutes}p`
                        : l.status === 'ABSENT'
                        ? 'Vắng mặt'
                        : l.status === 'LEAVE'
                        ? 'Nghỉ phép'
                        : 'Đúng giờ'}
                    </span>
                    {l.needsConfirmation && l.userId === currentUser.id && (
                      <button
                        onClick={() => handleConfirmAutoCheckout(l.id)}
                        className="ml-2 px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold"
                      >
                        Xác nhận giờ ra
                      </button>
                    )}
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

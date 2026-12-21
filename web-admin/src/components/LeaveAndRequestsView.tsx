'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { CalendarPlus, Clock, Check, X, Gift } from 'lucide-react';
import { apiFetch, getSocketConfig } from '@/lib/api';

const LEAVE_CATEGORIES = [
  { value: 'CLIENT_VISIT_OUT', label: 'Xin đi gặp khách hàng' },
  { value: 'PAID_FULL', label: 'Nghỉ có phép — Cả ngày (1.0)' },
  { value: 'PAID_MORNING', label: 'Nghỉ có phép — Buổi sáng (0.5)' },
  { value: 'PAID_AFTERNOON', label: 'Nghỉ có phép — Buổi chiều (0.5)' },
  { value: 'UNPAID_FULL', label: 'Nghỉ không phép — Cả ngày (1.0)' },
  { value: 'UNPAID_MORNING', label: 'Nghỉ không phép — Buổi sáng (0.5)' },
  { value: 'UNPAID_AFTERNOON', label: 'Nghỉ không phép — Buổi chiều (0.5)' },
  { value: 'WORK_ON_HOLIDAY', label: 'Yêu cầu làm việc ngày nghỉ' },
  { value: 'OVERTIME', label: 'Yêu cầu làm thêm ngoài giờ (OT)' },
  { value: 'WFH_BUSINESS_TRIP', label: 'Xin Công tác / WFH' },
];

const STATUS_BADGE: Record<string, string> = {
  PENDING_LEADER: 'bg-amber-100 text-amber-800',
  PENDING_HR: 'bg-blue-100 text-blue-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800',
};

const STATUS_LABEL: Record<string, string> = {
  PENDING_LEADER: 'Chờ Leader duyệt',
  PENDING_HR: 'Chờ HR duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
};

export default function LeaveAndRequestsView({ currentUser }: { currentUser: any }) {
  const [leaves, setLeaves] = useState<any[]>([]);
  const [corrections, setCorrections] = useState<any[]>([]);
  const [quotas, setQuotas] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [subTab, setSubTab] = useState<'CREATE' | 'LIST' | 'QUOTA'>('CREATE');

  // Leave form
  const today = new Date().toISOString().slice(0, 10);
  const [category, setCategory] = useState('PAID_MORNING');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [reason, setReason] = useState('');

  // Time correction form
  const [tcDate, setTcDate] = useState(today);
  const [tcIn, setTcIn] = useState('08:30');
  const [tcOut, setTcOut] = useState('17:30');
  const [tcReason, setTcReason] = useState('');

  // HR Grant Quota form
  const [grantUserIds, setGrantUserIds] = useState<string[]>([]);
  const [grantDeptFilter, setGrantDeptFilter] = useState('');
  const [grantSearch, setGrantSearch] = useState('');
  const [grantDays, setGrantDays] = useState('1');
  const [grantExpires, setGrantExpires] = useState('2027-03-31');

  const isHrOrAdmin = ['HR', 'SUPER_ADMIN'].includes(currentUser.role);
  const canReview = ['LEADER', 'HR', 'SUPER_ADMIN'].includes(currentUser.role);

  const loadAll = async () => {
    try {
      const [l, c, q] = await Promise.all([
        apiFetch('/api/hr/leave-requests'),
        apiFetch('/api/hr/time-corrections'),
        apiFetch('/api/hr/leave-quotas'),
      ]);
      setLeaves(l);
      setCorrections(c);
      setQuotas(q);
      if (isHrOrAdmin) {
        apiFetch('/api/hr/users').then(setUsers).catch(() => {});
        apiFetch('/api/hr/departments').then(setDepartments).catch(() => {});
      }
    } catch (e: any) {
      setErr(e.message || 'Không thể tải dữ liệu đơn từ');
    }
  };

  useEffect(() => {
    loadAll();
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socket.on('hr_request_created', () => loadAll());
    socket.on('hr_request_updated', () => loadAll());
    return () => {
      socket.disconnect();
    };
  }, []);

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiFetch('/api/hr/leave-requests', {
        method: 'POST',
        body: JSON.stringify({ category, startDate, endDate, reason }),
      });
      setReason('');
      setMsg('Đã gửi đơn xin nghỉ / đề xuất!');
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const submitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await apiFetch('/api/hr/time-corrections', {
        method: 'POST',
        body: JSON.stringify({
          targetDate: tcDate,
          requestedCheckIn: `${tcDate}T${tcIn}:00`,
          requestedCheckOut: `${tcDate}T${tcOut}:00`,
          reason: tcReason,
        }),
      });
      setTcReason('');
      setMsg('Đã gửi yêu cầu chỉnh sửa giờ ra/vào!');
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const reviewLeave = async (id: string, action: 'APPROVE' | 'REJECT') => {
    try {
      await apiFetch(`/api/hr/leave-requests/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const reviewCorrection = async (id: string, action: 'APPROVE' | 'REJECT') => {
    try {
      await apiFetch(`/api/hr/time-corrections/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleGrantQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantUserIds.length) return;
    await apiFetch('/api/hr/leave-quotas/grant', {
      method: 'POST',
      body: JSON.stringify({
        userIds: grantUserIds,
        totalDays: Number(grantDays),
        expiresAt: grantExpires || undefined,
      }),
    });
    setGrantUserIds([]);
    setMsg('HR đã cấp phép có lương thành công!');
    loadAll();
  };

  return (
    <div className="space-y-4">
      {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{err}</div>}
      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">{msg}</div>}

      {/* Segmented Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white border border-slate-200 rounded-xl p-1.5">
        <button
          type="button"
          onClick={() => setSubTab('CREATE')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
            subTab === 'CREATE' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Gửi đơn & Sửa giờ mới
        </button>
        <button
          type="button"
          onClick={() => setSubTab('LIST')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
            subTab === 'LIST' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Lịch sử & Duyệt ({leaves.length + corrections.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('QUOTA')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
            subTab === 'QUOTA' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {isHrOrAdmin ? 'Cấp & Quản lý Quỹ phép' : 'Quỹ phép của tôi'}
        </button>
      </div>

      {/* Top Forms: Leave Request + Time Correction */}
      {subTab === 'CREATE' && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={submitLeave} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <CalendarPlus className="w-5 h-5 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">Tạo Đơn Xin Nghỉ / OT / Công Tác</h3>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Loại đơn</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            >
              {LEAVE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Từ ngày</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Đến ngày</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Lý do</label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nhập lý do xin nghỉ hoặc nội dung công việc..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            Gửi đơn (Leader → HR duyệt)
          </button>
        </form>

        <form onSubmit={submitCorrection} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">Yêu Cầu Chỉnh Sửa Giờ Ra / Vào</h3>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Ngày cần sửa công</label>
            <input
              type="date"
              value={tcDate}
              onChange={(e) => setTcDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Giờ vào thực tế</label>
              <input
                type="time"
                value={tcIn}
                onChange={(e) => setTcIn(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Giờ ra thực tế</label>
              <input
                type="time"
                value={tcOut}
                onChange={(e) => setTcOut(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Lý do giải trình</label>
            <input
              type="text"
              required
              value={tcReason}
              onChange={(e) => setTcReason(e.target.value)}
              placeholder="VD: Quên checkout, đi gặp khách hàng sáng..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
          >
            Gửi yêu cầu sửa giờ
          </button>
        </form>
      </div>
      )}

      {/* HR Grant Leave Quota Section */}
      {subTab === 'QUOTA' && isHrOrAdmin && (() => {
        const q = grantSearch.trim().toLowerCase();
        const filteredUsers = users.filter((u) => {
          if (grantDeptFilter && u.department?.id !== grantDeptFilter && u.departmentId !== grantDeptFilter) {
            return false;
          }
          if (q) {
            const matchName = String(u.fullName || '').toLowerCase().includes(q);
            const matchCode = String(u.employeeCode || '').toLowerCase().includes(q);
            return matchName || matchCode;
          }
          return true;
        });

        const toggleUser = (id: string) => {
          setGrantUserIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
          );
        };

        const selectAllFiltered = () => {
          const ids = filteredUsers.map((u) => u.id);
          setGrantUserIds((prev) => Array.from(new Set([...prev, ...ids])));
        };

        return (
          <form onSubmit={handleGrantQuota} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gift className="w-5 h-5 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">HR Cấp / Cộng Quỹ Ngày Nghỉ Có Phép (Theo Team / Cá Nhân)</h3>
              </div>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                Đã chọn: {grantUserIds.length} nhân viên
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-3 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={grantDeptFilter}
                    onChange={(e) => setGrantDeptFilter(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-medium"
                  >
                    <option value="">Tất cả Team / Phòng ban ({users.length} NV)</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        Team: {d.name} ({d._count?.users ?? 0} NV)
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={grantSearch}
                    onChange={(e) => setGrantSearch(e.target.value)}
                    placeholder="Tìm theo Tên hoặc Mã NV (VD: 80032, Duyên)..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Hiển thị {filteredUsers.length} nhân sự</span>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={selectAllFiltered}
                      className="text-blue-600 hover:underline font-semibold"
                    >
                      Chọn tất cả đang lọc ({filteredUsers.length})
                    </button>
                    {grantUserIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setGrantUserIds([])}
                        className="text-red-600 hover:underline font-semibold"
                      >
                        Bỏ chọn hết
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-slate-50/50">
                  {filteredUsers.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      Không tìm thấy nhân viên phù hợp
                    </div>
                  ) : (
                    filteredUsers.map((u) => {
                      const checked = grantUserIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer transition ${
                            checked ? 'bg-emerald-50/80' : 'hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUser(u.id)}
                              className="rounded border-slate-300 text-emerald-600"
                            />
                            <span className="font-mono font-semibold text-slate-600 shrink-0">{u.employeeCode}</span>
                            <span className="font-semibold text-slate-900 truncate">{u.fullName}</span>
                            <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-600 text-[10px] truncate">
                              {u.department?.name || 'Chưa phân team'}
                            </span>
                          </div>
                          <span className="text-[11px] font-semibold text-emerald-700 shrink-0 tabular-nums">
                            Còn {u.remainingLeaveDays} ngày
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="space-y-3 flex flex-col justify-between">
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Số ngày cộng thêm</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={grantDays}
                      onChange={(e) => setGrantDays(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Thời hạn hiệu lực</label>
                    <input
                      type="date"
                      value={grantExpires}
                      onChange={(e) => setGrantExpires(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-nums"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={grantUserIds.length === 0}
                  className="w-full px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  Cấp ngày phép ({grantUserIds.length})
                </button>
              </div>
            </div>
          </form>
        );
      })()}

      {/* Leave Quotas Summary */}
      {subTab === 'QUOTA' && (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Quỹ Ngày Nghỉ Có Phép</h3>
          <span className="text-xs text-slate-500">{quotas.length} bản ghi</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Nhân viên</th>
                <th className="px-4 py-2.5">Tổng cấp</th>
                <th className="px-4 py-2.5">Đã dùng</th>
                <th className="px-4 py-2.5">Còn lại</th>
                <th className="px-4 py-2.5">Hết hạn</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {quotas.map((q) => (
                <tr key={q.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {q.user?.employeeCode} · {q.user?.fullName}
                  </td>
                  <td className="px-4 py-2.5">{q.totalDays.toFixed(2)}</td>
                  <td className="px-4 py-2.5">{q.usedDays.toFixed(2)}</td>
                  <td className="px-4 py-2.5 font-bold text-emerald-700">
                    {(q.totalDays - q.usedDays).toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">
                    {q.expiresAt ? new Date(q.expiresAt).toLocaleDateString('vi-VN') : 'Không thời hạn'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Leave Requests Table */}
      {subTab === 'LIST' && (
      <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Danh Sách Đơn Xin Nghỉ & Đề Xuất</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Nhân viên</th>
                <th className="px-4 py-2.5">Loại</th>
                <th className="px-4 py-2.5">Thời gian</th>
                <th className="px-4 py-2.5">Số ngày</th>
                <th className="px-4 py-2.5">Lý do</th>
                <th className="px-4 py-2.5">Trạng thái</th>
                {canReview && <th className="px-4 py-2.5 text-right">Duyệt</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leaves.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-slate-900">{l.user?.fullName}</td>
                  <td className="px-4 py-2.5">
                    {LEAVE_CATEGORIES.find((c) => c.value === l.category)?.label || l.category}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {l.startDate} → {l.endDate}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums font-semibold">{l.daysCount}</td>
                  <td className="px-4 py-2.5 text-slate-600">{l.reason}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_BADGE[l.status] || ''}`}>
                      {STATUS_LABEL[l.status] || l.status}
                    </span>
                  </td>
                  {canReview && (
                    <td className="px-4 py-2.5 text-right space-x-1">
                      {(l.status === 'PENDING_LEADER' || (l.status === 'PENDING_HR' && isHrOrAdmin)) && (
                        <>
                          <button
                            onClick={() => reviewLeave(l.id, 'APPROVE')}
                            className="p-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            title="Duyệt"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => reviewLeave(l.id, 'REJECT')}
                            className="p-1 rounded bg-red-50 text-red-700 hover:bg-red-100"
                            title="Từ chối"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Time Corrections Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Yêu Cầu Chỉnh Sửa Giờ Ra / Vào</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Nhân viên</th>
                <th className="px-4 py-2.5">Ngày</th>
                <th className="px-4 py-2.5">Giờ vào / ra xin sửa</th>
                <th className="px-4 py-2.5">Lý do</th>
                <th className="px-4 py-2.5">Trạng thái</th>
                {canReview && <th className="px-4 py-2.5 text-right">Duyệt</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {corrections.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-slate-900">{c.user?.fullName}</td>
                  <td className="px-4 py-2.5 tabular-nums">{c.targetDate}</td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {c.requestedCheckIn ? new Date(c.requestedCheckIn).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '-'}
                    {' → '}
                    {c.requestedCheckOut ? new Date(c.requestedCheckOut).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '-'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{c.reason}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_BADGE[c.status] || ''}`}>
                      {STATUS_LABEL[c.status] || c.status}
                    </span>
                  </td>
                  {canReview && (
                    <td className="px-4 py-2.5 text-right space-x-1">
                      {(c.status === 'PENDING_LEADER' || (c.status === 'PENDING_HR' && isHrOrAdmin)) && (
                        <>
                          <button
                            onClick={() => reviewCorrection(c.id, 'APPROVE')}
                            className="p-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => reviewCorrection(c.id, 'REJECT')}
                            className="p-1 rounded bg-red-50 text-red-700 hover:bg-red-100"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </div>
      )}
    </div>
  );
}

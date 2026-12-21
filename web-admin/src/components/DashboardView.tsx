'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  CalendarDays,
  FileSpreadsheet,
  MapPin,
  Shield,
  Users,
  Check,
  X,
  Megaphone,
  ArrowRight,
  LogOut,
  Monitor,
  Globe,
} from 'lucide-react';
import { apiFetch, getSocketConfig } from '@/lib/api';

type TabKey = 'dashboard' | 'chat' | 'sale' | 'leaves' | 'payroll' | 'staff' | 'network';

export default function DashboardView({
  currentUser,
  onNavigate,
}: {
  currentUser: any;
  onNavigate: (tab: TabKey) => void;
}) {
  const [now, setNow] = useState(new Date());
  const [todayLog, setTodayLog] = useState<any>(null);
  const [pendingLeaves, setPendingLeaves] = useState<any[]>([]);
  const [pendingCorrections, setPendingCorrections] = useState<any[]>([]);
  const [pendingUserReqs, setPendingUserReqs] = useState<any[]>([]);
  const [openTickets, setOpenTickets] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [teamStats, setTeamStats] = useState({ total: 0, present: 0, late: 0 });
  const [devicesCount, setDevicesCount] = useState({ total: 0, locked: 0 });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const isLeader = currentUser.role === 'LEADER';
  const isHrOrAdmin = ['HR', 'SUPER_ADMIN'].includes(currentUser.role);
  const isItOrAdmin = ['IT_HELPDESK', 'SUPER_ADMIN'].includes(currentUser.role);
  const todayStr = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const loadDashboard = async () => {
    try {
      const m = now.getMonth() + 1;
      const y = now.getFullYear();
      const [logs, leaves, corrections, anns, tickets] = await Promise.all([
        apiFetch(`/api/attendance/logs?month=${m}&year=${y}`).catch(() => []),
        apiFetch('/api/hr/leave-requests').catch(() => []),
        apiFetch('/api/hr/time-corrections').catch(() => []),
        apiFetch('/api/chat/announcements').catch(() => []),
        apiFetch('/api/devices/tickets').catch(() => []),
      ]);

      const myToday = logs.find((l: any) => l.userId === currentUser.id && l.date === todayStr);
      setTodayLog(myToday || null);

      const todayLogs = logs.filter((l: any) => l.date === todayStr);
      const lateCount = todayLogs.filter((l: any) => l.status === 'LATE').length;

      if (isLeader || isHrOrAdmin) {
        const users = await apiFetch('/api/hr/users').catch(() => []);
        setTeamStats({ total: users.length, present: todayLogs.length, late: lateCount });
      } else {
        setTeamStats({ total: 1, present: myToday ? 1 : 0, late: myToday?.status === 'LATE' ? 1 : 0 });
      }

      const targetStatus = isLeader ? 'PENDING_LEADER' : isHrOrAdmin ? 'PENDING_HR' : null;
      setPendingLeaves(
        targetStatus ? leaves.filter((r: any) => r.status === targetStatus) : leaves.slice(0, 5),
      );
      setPendingCorrections(
        targetStatus ? corrections.filter((r: any) => r.status === targetStatus) : corrections.slice(0, 5),
      );

      setAnnouncements(
        anns.filter((a: any) => !a.reads?.some((r: any) => r.userId === currentUser.id)),
      );
      setOpenTickets(tickets.filter((t: any) => t.status === 'OPEN'));

      if (isHrOrAdmin) {
        apiFetch('/api/hr/user-requests')
          .then((list: any[]) => setPendingUserReqs(list.filter((r) => r.status === 'PENDING')))
          .catch(() => {});
      }
      if (isItOrAdmin) {
        apiFetch('/api/devices')
          .then((devs: any[]) =>
            setDevicesCount({ total: devs.length, locked: devs.filter((d) => d.isLocked).length }),
          )
          .catch(() => {});
      }
    } catch {
      // Handled per sub-call
    }
  };

  useEffect(() => {
    loadDashboard();
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socket.on('hr_request_created', loadDashboard);
    socket.on('hr_request_updated', loadDashboard);
    socket.on('attendance_updated', loadDashboard);
    socket.on('ticket_created', loadDashboard);
    socket.on('ticket_updated', loadDashboard);
    return () => {
      socket.disconnect();
    };
  }, [currentUser.id]);

  const handleCheckout = async () => {
    setErr('');
    setMsg('');
    try {
      const res = await apiFetch('/api/attendance/checkout', { method: 'POST' });
      setMsg(`Đã Check-out lúc ${new Date(res.checkOutAt).toLocaleTimeString('vi-VN')}`);
      loadDashboard();
    } catch (e: any) {
      setErr(e.message || 'Không thể Check-out');
    }
  };

  const quickReviewLeave = async (id: string, action: 'APPROVE' | 'REJECT') => {
    setBusyId(id);
    setErr('');
    try {
      await apiFetch(`/api/hr/leave-requests/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setMsg(action === 'APPROVE' ? 'Đã duyệt đơn thành công!' : 'Đã từ chối đơn.');
      loadDashboard();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const quickReviewCorrection = async (id: string, action: 'APPROVE' | 'REJECT') => {
    setBusyId(id);
    setErr('');
    try {
      await apiFetch(`/api/hr/time-corrections/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setMsg(action === 'APPROVE' ? 'Đã duyệt yêu cầu sửa giờ!' : 'Đã từ chối yêu cầu.');
      loadDashboard();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const quickClaimTicket = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/devices/tickets/${id}/claim`, { method: 'POST' });
      setMsg('Đã tiếp nhận Ticket hỗ trợ!');
      loadDashboard();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const markAnnRead = async (id: string) => {
    await apiFetch(`/api/chat/announcements/${id}/read`, { method: 'POST' });
    setMsg('Đã ký xác nhận đọc thông báo.');
    loadDashboard();
  };

  const hour = now.getHours();
  const greeting = hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';

  return (
    <div className="space-y-5">
      {/* Top Hero Command Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-blue-950 text-white rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-200 text-[11px] font-semibold">
              {currentUser.department?.name || 'Toàn Công Ty'}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 text-[11px] font-mono">
              {currentUser.employeeCode} · {currentUser.role}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 ${
                currentUser.allowExternalAccess
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  : 'bg-slate-700/70 text-slate-300'
              }`}
            >
              <Globe className="w-3 h-3" />
              {currentUser.allowExternalAccess ? 'Cho phép 4G/5G' : 'Mạng LAN Nội Bộ'}
            </span>
          </div>
          <h2 className="text-xl md:text-2xl font-bold tracking-tight">
            {greeting}, {currentUser.fullName}
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Ca làm việc chuẩn: <span className="font-mono text-white">08:30 – 17:30</span> · Chúc bạn một ngày làm việc hiệu quả.
          </p>
        </div>

        <div className="flex items-center gap-4 bg-white/10 backdrop-blur-xs border border-white/10 rounded-xl px-4 py-3 shrink-0">
          <Clock className="w-7 h-7 text-blue-300 shrink-0" />
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums leading-none">
              {now.toLocaleTimeString('vi-VN')}
            </div>
            <div className="text-[11px] text-slate-300 mt-1 capitalize">
              {now.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
            </div>
          </div>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg('')} className="text-emerald-600 hover:underline">Đóng</button>
        </div>
      )}
      {err && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-between">
          <span>{err}</span>
          <button onClick={() => setErr('')} className="text-red-600 hover:underline">Đóng</button>
        </div>
      )}

      {/* Unread Mandatory Announcements Alert */}
      {announcements.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-amber-900 text-xs font-bold">
            <Megaphone className="w-4 h-4 text-amber-600" />
            Bạn có {announcements.length} thông báo bắt buộc chưa ký nhận đã đọc
          </div>
          {announcements.map((a) => (
            <div
              key={a.id}
              className="bg-white border border-amber-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <div className="text-xs font-bold text-slate-900">{a.title}</div>
                <div className="text-xs text-slate-600 mt-0.5">{a.content}</div>
              </div>
              <button
                onClick={() => markAnnRead(a.id)}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
              >
                Ký xác nhận đã đọc
              </button>
            </div>
          ))}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Chấm công hôm nay</div>
          <div className="mt-2 flex items-center justify-between">
            <div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {todayLog?.checkInAt
                  ? new Date(todayLog.checkInAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                  : 'Chưa vào ca'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {todayLog?.checkOutAt
                  ? `Ra ca: ${new Date(todayLog.checkOutAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
                  : todayLog?.checkInAt
                  ? todayLog.status === 'LATE'
                    ? `Đi muộn ${todayLog.lateMinutes}p`
                    : 'Đúng giờ'
                  : 'Mở Desktop Agent hoặc Quét QR'}
              </div>
            </div>
            {todayLog?.checkInAt && !todayLog?.checkOutAt ? (
              <button
                onClick={handleCheckout}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" /> Ra về
              </button>
            ) : (
              <CheckCircle2 className={`w-6 h-6 ${todayLog ? 'text-emerald-500' : 'text-slate-300'}`} />
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">
            {isLeader || isHrOrAdmin ? 'Đi làm hôm nay' : 'Quỹ phép có lương'}
          </div>
          <div className="mt-2 flex items-center justify-between">
            <div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {isLeader || isHrOrAdmin
                  ? `${teamStats.present} / ${teamStats.total}`
                  : `${(currentUser.remainingLeaveDays ?? 0).toFixed(1)} ngày`}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {isLeader || isHrOrAdmin
                  ? `${teamStats.late} nhân sự đi muộn`
                  : 'Phép năm khả dụng'}
              </div>
            </div>
            <Users className="w-6 h-6 text-blue-500" />
          </div>
        </div>

        <div
          onClick={() => onNavigate('leaves')}
          className="bg-white border border-slate-200 rounded-xl p-4 cursor-pointer hover:border-blue-300 transition"
        >
          <div className="text-[11px] font-semibold text-slate-500 uppercase">
            {isLeader || isHrOrAdmin ? 'Đơn chờ bạn duyệt' : 'Đơn từ gần đây'}
          </div>
          <div className="mt-2 flex items-center justify-between">
            <div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {pendingLeaves.length + pendingCorrections.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {pendingLeaves.length} nghỉ phép · {pendingCorrections.length} sửa giờ
              </div>
            </div>
            <CalendarDays className="w-6 h-6 text-amber-500" />
          </div>
        </div>

        <div
          onClick={() => onNavigate(isHrOrAdmin && !isItOrAdmin ? 'staff' : 'network')}
          className="bg-white border border-slate-200 rounded-xl p-4 cursor-pointer hover:border-blue-300 transition"
        >
          <div className="text-[11px] font-semibold text-slate-500 uppercase">
            {isItOrAdmin ? 'IT Ticket & Thiết bị' : isHrOrAdmin ? 'Yêu cầu cấp User' : 'Hỗ trợ IT'}
          </div>
          <div className="mt-2 flex items-center justify-between">
            <div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {isHrOrAdmin && !isItOrAdmin ? pendingUserReqs.length : openTickets.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {isItOrAdmin
                  ? `${devicesCount.total} máy LAN (${devicesCount.locked} khóa)`
                  : isHrOrAdmin
                  ? 'Yêu cầu tạo tài khoản mới'
                  : 'Ticket đang mở'}
              </div>
            </div>
            {isItOrAdmin ? (
              <Monitor className="w-6 h-6 text-indigo-500" />
            ) : (
              <Shield className="w-6 h-6 text-indigo-500" />
            )}
          </div>
        </div>
      </div>

      {/* Quick Shortcuts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => onNavigate('sale')}
          className="bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 rounded-xl p-3.5 text-left transition flex items-center justify-between"
        >
          <div>
            <div className="text-xs font-bold text-slate-900">Check-in / Quét QR</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Văn phòng & Gặp khách</div>
          </div>
          <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
        </button>
        <button
          onClick={() => onNavigate('leaves')}
          className="bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 rounded-xl p-3.5 text-left transition flex items-center justify-between"
        >
          <div>
            <div className="text-xs font-bold text-slate-900">Gửi Đơn / Sửa Giờ</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Nghỉ phép, OT, Gặp khách</div>
          </div>
          <CalendarDays className="w-4 h-4 text-amber-600 shrink-0" />
        </button>
        <button
          onClick={() => onNavigate('payroll')}
          className="bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 rounded-xl p-3.5 text-left transition flex items-center justify-between"
        >
          <div>
            <div className="text-xs font-bold text-slate-900">Bảng Công & Lương</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Xem chi tiết theo tháng</div>
          </div>
          <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
        </button>
        <button
          onClick={() => onNavigate('network')}
          className="bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 rounded-xl p-3.5 text-left transition flex items-center justify-between"
        >
          <div>
            <div className="text-xs font-bold text-slate-900">
              {isItOrAdmin ? 'Mạng LAN & Xử Lý Ticket' : 'Báo Hỗ Trợ IT'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {isItOrAdmin ? 'Quản lý máy, Remote & Ticket' : 'Ticket & Remote Support'}
            </div>
          </div>
          <Shield className="w-4 h-4 text-indigo-600 shrink-0" />
        </button>
      </div>

      {/* Actionable Approval Queue for Leader / HR */}
      {(isLeader || isHrOrAdmin) && (pendingLeaves.length > 0 || pendingCorrections.length > 0) && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Hàng Chờ Duyệt Nhanh ({isLeader ? 'Cấp Leader' : 'Cấp HR'})
            </h3>
            <button
              onClick={() => onNavigate('leaves')}
              className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
            >
              Xem tất cả <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {pendingLeaves.map((r) => (
              <div key={r.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-slate-900">{r.user?.fullName}</span>{' '}
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold text-[10px]">
                    {r.category === 'CLIENT_VISIT_OUT' ? 'Xin đi gặp khách' : r.category}
                  </span>
                  <div className="text-slate-500 mt-0.5">
                    {r.startDate} → {r.endDate} · Lý do: {r.reason}
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    disabled={busyId === r.id}
                    onClick={() => quickReviewLeave(r.id, 'APPROVE')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" /> Duyệt
                  </button>
                  <button
                    disabled={busyId === r.id}
                    onClick={() => quickReviewLeave(r.id, 'REJECT')}
                    className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" /> Từ chối
                  </button>
                </div>
              </div>
            ))}
            {pendingCorrections.map((c) => (
              <div key={c.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-slate-900">{c.user?.fullName}</span>{' '}
                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold text-[10px]">
                    Sửa giờ công ({c.targetDate})
                  </span>
                  <div className="text-slate-500 mt-0.5">Lý do: {c.reason}</div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    disabled={busyId === c.id}
                    onClick={() => quickReviewCorrection(c.id, 'APPROVE')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" /> Duyệt
                  </button>
                  <button
                    disabled={busyId === c.id}
                    onClick={() => quickReviewCorrection(c.id, 'REJECT')}
                    className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" /> Từ chối
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actionable IT Queue */}
      {isItOrAdmin && openTickets.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Ticket IT Chờ Tiếp Nhận ({openTickets.length})</h3>
            <button
              onClick={() => onNavigate('network')}
              className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
            >
              Mở IT Helpdesk <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {openTickets.slice(0, 5).map((t) => (
              <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{t.title}</div>
                  <div className="text-slate-500 mt-0.5">
                    Từ: {t.user?.fullName} ({t.user?.employeeCode}) · Mức độ: {t.priority}
                  </div>
                </div>
                <button
                  disabled={busyId === t.id}
                  onClick={() => quickClaimTicket(t.id)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold shrink-0 disabled:opacity-50"
                >
                  Nhận xử lý
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

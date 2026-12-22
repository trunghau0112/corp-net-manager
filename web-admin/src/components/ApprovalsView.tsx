'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Inbox, Check, X, AlertTriangle, Clock, CalendarDays, UserPlus, Laptop, KeyRound } from 'lucide-react';
import { apiFetch, getSocketConfig } from '@/lib/api';

export default function ApprovalsView({ currentUser }: { currentUser: any }) {
  const [items, setItems] = useState<any[]>([]);
  const [filterKind, setFilterKind] = useState<string>('ALL');
  const [selected, setSelected] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const list = await apiFetch('/api/hr/approvals');
      setItems(list);
      if (list.length > 0) {
        setSelected((prev: any) =>
          prev ? list.find((x: any) => x.id === prev.id && x.kind === prev.kind) || list[0] : list[0],
        );
      } else {
        setSelected(null);
      }
    } catch (e: any) {
      setErr(e.message || 'Không thể tải hộp thư phê duyệt');
    }
  };

  useEffect(() => {
    load();
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socket.on('hr_request_created', load);
    socket.on('hr_request_updated', load);
    return () => {
      socket.disconnect();
    };
  }, []);

  const handleAction = async (item: any, approve: boolean) => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      if (item.kind === 'LEAVE') {
        await apiFetch(`/api/hr/leave-requests/${item.id}/review`, {
          method: 'POST',
          body: JSON.stringify({ action: approve ? 'APPROVE' : 'REJECT', rejectedReason: rejectReason || undefined }),
        });
      } else if (item.kind === 'TIME_CORRECTION') {
        await apiFetch(`/api/hr/time-corrections/${item.id}/review`, {
          method: 'POST',
          body: JSON.stringify({ action: approve ? 'APPROVE' : 'REJECT', rejectedReason: rejectReason || undefined }),
        });
      } else if (item.kind === 'USER_CREATION') {
        const res = await apiFetch(`/api/hr/user-requests/${item.id}/review`, {
          method: 'POST',
          body: JSON.stringify({ approve }),
        });
        if (approve && res.createdUser) {
          setMsg(`Đã tạo user ${res.createdUser.username} | MK 1 lần: ${res.tempPassword}`);
        }
      } else if (item.kind === 'DEVICE_CHANGE') {
        await apiFetch(`/api/devices/change-requests/${item.id}/review`, {
          method: 'POST',
          body: JSON.stringify({ approve }),
        });
      } else if (item.kind === 'PASSWORD_RESET') {
        if (!approve) throw new Error('Yêu cầu quên mật khẩu chỉ hỗ trợ Cấp lại MK');
        const res = await apiFetch(`/api/auth/reset-requests/${item.id}/approve`, { method: 'POST' });
        setMsg(`Đã cấp lại mật khẩu tạm: ${res.tempPassword || '123456'}`);
      } else if (item.kind === 'USERNAME_CHANGE') {
        await apiFetch(`/api/hr/username-change-requests/${item.id}/review`, {
          method: 'POST',
          body: JSON.stringify({
            action: approve ? 'APPROVE' : 'REJECT',
            rejectedReason: rejectReason || undefined,
          }),
        });
      }
      if (!msg) setMsg(approve ? `Đã phê duyệt: ${item.title}` : `Đã từ chối: ${item.title}`);
      setRejectReason('');
      await load();
    } catch (e: any) {
      setErr(e.message || 'Thao tác thất bại');
    } finally {
      setBusy(false);
    }
  };

  const filtered = filterKind === 'ALL' ? items : items.filter((i) => i.kind === filterKind);

  const kindIcon = (kind: string) => {
    if (kind === 'LEAVE') return <CalendarDays className="w-4 h-4 text-blue-600" />;
    if (kind === 'TIME_CORRECTION') return <Clock className="w-4 h-4 text-amber-600" />;
    if (kind === 'USER_CREATION') return <UserPlus className="w-4 h-4 text-emerald-600" />;
    if (kind === 'DEVICE_CHANGE') return <Laptop className="w-4 h-4 text-indigo-600" />;
    return <KeyRound className="w-4 h-4 text-rose-600" />;
  };

  return (
    <div className="space-y-4">
      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{err}</div>}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs grid grid-cols-1 lg:grid-cols-12 min-h-[560px]">
        {/* Left List */}
        <div className="lg:col-span-5 border-r border-slate-200 flex flex-col">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Inbox className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Hộp Thư Phê Duyệt ({items.length})</h3>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                ['ALL', 'Tất cả'],
                ['LEAVE', 'Nghỉ / Gặp khách'],
                ['TIME_CORRECTION', 'Sửa giờ'],
                ['USER_CREATION', 'Cấp User'],
                ['USERNAME_CHANGE', 'Đổi User'],
                ['DEVICE_CHANGE', 'Đổi máy'],
              ].map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setFilterKind(k)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                    filterKind === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Tuyệt vời! Không có yêu cầu nào đang chờ bạn duyệt.
              </div>
            ) : (
              filtered.map((item) => {
                const isSel = selected?.id === item.id && selected?.kind === item.kind;
                return (
                  <button
                    key={`${item.kind}-${item.id}`}
                    onClick={() => setSelected(item)}
                    className={`w-full text-left p-4 transition flex items-start gap-3 ${
                      isSel ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">{kindIcon(item.kind)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        {item.requesterName} ({item.requesterCode}) · {item.departmentName}
                      </div>
                      {item.context?.teamConcurrentLeaves > 0 && (
                        <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                          <AlertTriangle className="w-3 h-3" /> {item.context.teamConcurrentLeaves} người team nghỉ trùng
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail Inspector */}
        <div className="lg:col-span-7 p-6 flex flex-col justify-between bg-slate-50/40">
          {selected ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                    {selected.kind} · {selected.status}
                  </span>
                  <h2 className="text-lg font-bold text-slate-900 mt-1.5">{selected.title}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Người gửi: <b>{selected.requesterName}</b> ({selected.requesterCode}) · {selected.departmentName} ·{' '}
                    {new Date(selected.createdAt).toLocaleString('vi-VN')}
                  </p>
                </div>
              </div>

              {/* Smart Context Card */}
              {(selected.kind === 'LEAVE' || selected.kind === 'TIME_CORRECTION') && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Ngữ Cảnh Thông Minh</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    {selected.kind === 'LEAVE' && (
                      <>
                        <div className="p-2.5 rounded-lg bg-slate-50">
                          <div className="text-slate-500 text-[11px]">Nghỉ trùng team</div>
                          <div className={`font-bold mt-0.5 ${selected.context.teamConcurrentLeaves > 0 ? 'text-amber-600' : 'text-emerald-700'}`}>
                            {selected.context.teamConcurrentLeaves} người trùng ngày
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-50">
                          <div className="text-slate-500 text-[11px]">Quỹ phép còn lại</div>
                          <div className="font-bold text-slate-900 mt-0.5">{selected.context.remainingLeaveDays} ngày</div>
                        </div>
                      </>
                    )}
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <div className="text-slate-500 text-[11px]">Đi muộn tháng này</div>
                      <div className="font-bold text-slate-900 mt-0.5">{selected.context.monthLateCount} lần</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Payload Details */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                {selected.kind === 'LEAVE' && (
                  <>
                    <div><b>Thời gian:</b> {selected.payload.startDate} → {selected.payload.endDate} ({selected.payload.daysCount} ngày)</div>
                    <div><b>Lý do:</b> {selected.payload.reason}</div>
                  </>
                )}
                {selected.kind === 'TIME_CORRECTION' && (
                  <>
                    <div><b>Ngày cần sửa:</b> {selected.payload.targetDate}</div>
                    <div>
                      <b>Giờ xin sửa:</b>{' '}
                      {selected.payload.requestedCheckIn ? new Date(selected.payload.requestedCheckIn).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '-'} →{' '}
                      {selected.payload.requestedCheckOut ? new Date(selected.payload.requestedCheckOut).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '-'}
                    </div>
                    <div><b>Lý do:</b> {selected.payload.reason}</div>
                  </>
                )}
                {selected.kind === 'USER_CREATION' && (
                  <>
                    <div><b>Họ tên:</b> {selected.payload.fullName} · <b>SĐT:</b> {selected.payload.phone || '-'}</div>
                    <div><b>Vai trò:</b> {selected.payload.role} · <b>Ghi chú:</b> {selected.payload.note || '-'}</div>
                  </>
                )}
                {selected.kind === 'DEVICE_CHANGE' && (
                  <>
                    <div><b>Hostname mới:</b> {selected.payload.hostname} · <b>IP:</b> {selected.payload.ipAddress}</div>
                    <div><b>UUID:</b> {selected.payload.hardwareUuid}</div>
                  </>
                )}
                {selected.kind === 'USERNAME_CHANGE' && (
                  <>
                    <div>
                      <b>Tên đăng nhập cũ:</b> <span className="font-mono">{selected.payload.currentUsername}</span> →{' '}
                      <b>Tên mới xin đổi:</b> <span className="font-mono text-blue-700">{selected.payload.newUsername}</span>
                    </div>
                    <div><b>Lý do:</b> {selected.payload.reason || 'Không ghi chú'}</div>
                  </>
                )}
                {selected.kind === 'PASSWORD_RESET' && (
                  <div><b>Tài khoản / Mã NV:</b> {selected.payload.usernameOrCode}</div>
                )}
              </div>

              <div className="space-y-3 pt-2">
                <input
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Nhập lý do từ chối (nếu từ chối)..."
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                />
                <div className="flex gap-3">
                  <button
                    disabled={busy}
                    onClick={() => handleAction(selected, true)}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" /> Phê duyệt ngay
                  </button>
                  {selected.kind !== 'PASSWORD_RESET' && (
                    <button
                      disabled={busy}
                      onClick={() => handleAction(selected, false)}
                      className="px-5 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <X className="w-4 h-4" /> Từ chối
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-xs">
              <Inbox className="w-10 h-10 mb-2 text-slate-300" />
              Chọn một yêu cầu ở cột bên trái để xem chi tiết & ngữ cảnh phê duyệt.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Monitor, Power, Lock, Unlock, KeyRound, Wrench, Server, Check, X, MessageSquare, UserCheck, ScreenShare, Laptop } from 'lucide-react';
import { apiFetch, getSocketConfig } from '@/lib/api';
import RemoteViewerModal from '@/components/RemoteViewerModal';

const TICKET_STATUS_BADGE: Record<string, string> = {
  OPEN: 'bg-amber-100 text-amber-800',
  IN_PROGRESS: 'bg-blue-100 text-blue-800',
  RESOLVED: 'bg-emerald-100 text-emerald-800',
  CLOSED: 'bg-slate-200 text-slate-700',
};

export default function NetworkAndItView({ currentUser }: { currentUser: any }) {
  const [devices, setDevices] = useState<any[]>([]);
  const [resetReqs, setResetReqs] = useState<any[]>([]);
  const [deviceReqs, setDeviceReqs] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [health, setHealth] = useState<any>(null);
  const [msg, setMsg] = useState('');

  // Asset creation form
  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetCategory, setAssetCategory] = useState('LAPTOP');
  const [assetSerial, setAssetSerial] = useState('');
  const [assetUserId, setAssetUserId] = useState('');

  // New IT Ticket form (Structured Categories)
  const [ticketCategory, setTicketCategory] = useState<'HARDWARE_NETWORK' | 'CREATE_USER' | 'DEVICE_REQUEST' | 'SOFTWARE_ACCESS'>('HARDWARE_NETWORK');
  const [ticketTitle, setTicketTitle] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [ticketPriority, setTicketPriority] = useState('MEDIUM');
  // Structured fields for CREATE_USER ticket
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpPhone, setNewEmpPhone] = useState('');
  const [newEmpRole, setNewEmpRole] = useState('FIELD_SALE');
  const [newEmpExternal, setNewEmpExternal] = useState(true);

  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [hideResolved, setHideResolved] = useState(false);
  const [remoteTarget, setRemoteTarget] = useState<{ userId: string; name: string; ticketTitle?: string } | null>(null);

  const isItOrAdmin = ['IT_HELPDESK', 'SUPER_ADMIN'].includes(currentUser.role);
  const canViewAssets = ['IT_HELPDESK', 'HR', 'SUPER_ADMIN'].includes(currentUser.role);
  const canRequestNewUser = ['LEADER', 'HR'].includes(currentUser.role);

  const load = async () => {
    apiFetch('/api/devices/tickets')
      .then(setTickets)
      .catch((e: any) => setMsg(`Lỗi tải danh sách Ticket: ${e.message}`));
    if (canViewAssets) {
      apiFetch('/api/devices/assets')
        .then(setAssets)
        .catch((e: any) => setMsg(`Lỗi tải tài sản: ${e.message}`));
    }
    if (isItOrAdmin) {
      apiFetch('/api/hr/directory').then(setAllUsers).catch(() => {});
      Promise.all([
        apiFetch('/api/devices'),
        apiFetch('/api/auth/reset-requests'),
        apiFetch('/api/devices/change-requests'),
        apiFetch('/api/devices/settings'),
        apiFetch('/api/devices/server-health'),
      ])
        .then(([d, r, dc, s, h]) => {
          setDevices(d);
          setResetReqs(r);
          setDeviceReqs(dc);
          setSettings(s);
          setHealth(h);
        })
        .catch((e: any) => setMsg(`Lỗi tải dữ liệu IT: ${e.message}`));
    }
  };

  useEffect(() => {
    load();
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socket.on('ticket_created', () => load());
    socket.on('ticket_updated', () => load());
    return () => {
      socket.disconnect();
    };
  }, []);

  const claimTicket = async (id: string) => {
    try {
      await apiFetch(`/api/devices/tickets/${id}/claim`, { method: 'POST' });
      setExpandedTicketId(id);
      setMsg('Bạn đã nhận xử lý Ticket này!');
      load();
    } catch (e: any) {
      setMsg(`Lỗi: ${e.message}`);
    }
  };

  const resolveTicket = async (id: string) => {
    try {
      await apiFetch(`/api/devices/tickets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'RESOLVED' }),
      });
      setMsg('Đã đánh dấu Ticket hoàn tất!');
      load();
    } catch (e: any) {
      setMsg(`Lỗi: ${e.message}`);
    }
  };

  const sendTicketReply = async (e: React.FormEvent, ticketId: string) => {
    e.preventDefault();
    const text = (replyMap[ticketId] || '').trim();
    if (!text) return;
    try {
      await apiFetch(`/api/devices/tickets/${ticketId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: text }),
      });
      setReplyMap((prev) => ({ ...prev, [ticketId]: '' }));
      load();
    } catch (e: any) {
      setMsg(`Lỗi gửi phản hồi: ${e.message}`);
    }
  };

  const handleWol = async (id: string) => {
    try {
      const res = await apiFetch(`/api/devices/${id}/wol`, { method: 'POST' });
      setMsg(res.message);
    } catch (e: any) {
      setMsg(`Lỗi: ${e.message}`);
    }
  };

  const handleToggleLock = async (id: string, isLocked: boolean) => {
    try {
      await apiFetch(`/api/devices/${id}/lock`, {
        method: 'PATCH',
        body: JSON.stringify({ isLocked }),
      });
      load();
    } catch (e: any) {
      setMsg(`Lỗi: ${e.message}`);
    }
  };

  const handleApproveReset = async (id: string) => {
    try {
      const res = await apiFetch(`/api/auth/reset-requests/${id}/approve`, { method: 'POST' });
      setMsg(`Đã cấp mật khẩu tạm 1 lần cho ${res.username}: ${res.tempPassword} (Hết hạn sau 15 phút)`);
      load();
    } catch (e: any) {
      setMsg(`Lỗi: ${e.message}`);
    }
  };

  const handleReviewDeviceChange = async (id: string, approve: boolean) => {
    try {
      await apiFetch(`/api/devices/change-requests/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ approve }),
      });
      load();
    } catch (e: any) {
      setMsg(`Lỗi: ${e.message}`);
    }
  };

  const toggleIdleTracking = async () => {
    try {
      const next = settings.enable_idle_tracking === 'true' ? 'false' : 'true';
      await apiFetch('/api/devices/settings', {
        method: 'POST',
        body: JSON.stringify({ key: 'enable_idle_tracking', value: next }),
      });
      load();
    } catch (e: any) {
      setMsg(`Lỗi: ${e.message}`);
    }
  };

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      let finalTitle = ticketTitle;
      let finalDesc = ticketDesc;

      if (ticketCategory === 'CREATE_USER') {
        finalTitle = `[Cấp User Mới] ${newEmpName}`;
        finalDesc = `Họ tên: ${newEmpName} | SĐT: ${newEmpPhone || '-'} | Vai trò: ${newEmpRole} | 4G/5G: ${newEmpExternal ? 'Cho phép' : 'Chỉ LAN'}${ticketDesc ? ` | Ghi chú: ${ticketDesc}` : ''}`;
      } else if (ticketCategory === 'DEVICE_REQUEST') {
        finalTitle = `[Thiết Bị / Bàn Giao] ${ticketTitle}`;
      } else if (ticketCategory === 'SOFTWARE_ACCESS') {
        finalTitle = `[Phần Mềm / Quyền] ${ticketTitle}`;
      } else {
        finalTitle = `[Hỗ Trợ IT / Mạng] ${ticketTitle}`;
      }

      await apiFetch('/api/devices/tickets', {
        method: 'POST',
        body: JSON.stringify({ title: finalTitle, description: finalDesc, priority: ticketPriority }),
      });
      setTicketTitle('');
      setTicketDesc('');
      setNewEmpName('');
      setNewEmpPhone('');
      setMsg('Đã gửi Ticket tới bộ phận IT!');
      load();
    } catch (e: any) {
      setMsg(`Lỗi gửi Ticket: ${e.message}`);
    }
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/devices/assets', {
        method: 'POST',
        body: JSON.stringify({
          code: assetCode.trim(),
          name: assetName.trim(),
          category: assetCategory,
          serialNumber: assetSerial.trim() || undefined,
          assignedToId: assetUserId || undefined,
        }),
      });
      setAssetCode('');
      setAssetName('');
      setAssetSerial('');
      setAssetUserId('');
      setMsg('Đã thêm & bàn giao tài sản thành công!');
      load();
    } catch (e: any) {
      setMsg(`Lỗi tạo tài sản: ${e.message}`);
    }
  };

  const [creatingTicketId, setCreatingTicketId] = useState<string | null>(null);

  const quickCreateUserFromTicket = async (t: any) => {
    if (creatingTicketId === t.id || t.status === 'RESOLVED') return;
    setCreatingTicketId(t.id);
    try {
      const nameMatch = t.description.match(/Họ tên:\s*([^|]+)/);
      const phoneMatch = t.description.match(/SĐT:\s*([^|]+)/);
      const roleMatch = t.description.match(/Vai trò:\s*([^|]+)/);
      const extMatch = t.description.match(/4G\/5G:\s*([^|]+)/);
      const fullName = (nameMatch?.[1] || t.title.replace('[Cấp User Mới]', '')).trim();
      const phone = phoneMatch?.[1]?.trim() === '-' ? '' : phoneMatch?.[1]?.trim();
      const role = roleMatch?.[1]?.trim() || 'FIELD_SALE';
      const allowExternalAccess = (extMatch?.[1] || '').includes('Cho phép');

      const code = String(Math.floor(80600 + Math.random() * 399));
      const uname =
        fullName
          .replace(/đ/g, 'd')
          .replace(/Đ/g, 'D')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '') + code.slice(-2);

      await apiFetch('/api/hr/users', {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: code,
          username: uname,
          fullName,
          phone,
          role,
          allowExternalAccess,
        }),
      });

      await apiFetch(`/api/devices/tickets/${t.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          content: `✅ [${currentUser.fullName}] Đã tạo tài khoản cho ${fullName}: Mã NV ${code} | Tên đăng nhập: ${uname} | Mật khẩu mặc định: 123456`,
        }),
      });
      await apiFetch(`/api/devices/tickets/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'RESOLVED' }),
      });
      setMsg(`Đã tạo user ${uname} và phản hồi tự động vào Ticket!`);
      load();
      window.dispatchEvent(new Event('lanhr:tickets-updated'));
    } catch (e: any) {
      setMsg(`Lỗi tạo user: ${e.message}`);
    } finally {
      setCreatingTicketId(null);
    }
  };

  return (
    <div className="space-y-6">
      {msg && <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold">{msg}</div>}

      {/* Server Health & Feature Flags */}
      {isItOrAdmin && health && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-emerald-600" /> Server Văn Phòng
            </div>
            <div className="text-base font-bold text-slate-900 mt-1 font-mono">{health.hostname}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">RAM Đang Dùng</div>
            <div className="text-base font-bold text-slate-900 mt-1 tabular-nums">
              {health.memoryUsedPercent}% ({health.totalMemGb} GB)
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">CPU Cores</div>
            <div className="text-base font-bold text-slate-900 mt-1 tabular-nums">{health.cpus} Cores</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">Theo dõi Idle</div>
              <div className="text-xs font-bold mt-1">
                {settings.enable_idle_tracking === 'true' ? 'ĐANG BẬT' : 'ĐANG TẮT (Mặc định)'}
              </div>
            </div>
            <button
              onClick={toggleIdleTracking}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
            >
              Đổi
            </button>
          </div>
        </div>
      )}

      {/* IT Exit PIN for Desktop Agent */}
      {isItOrAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-slate-900">Mã Thoát App Desktop (IT Exit PIN)</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Nhân viên phải nhập mã này mới tắt được CorpNet Desktop Agent trên máy tính.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 font-mono text-sm font-bold text-slate-900 tracking-widest">
              {settings.it_exit_pin || 'Chưa tạo'}
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  const newPin = String(Math.floor(100000 + Math.random() * 900000));
                  await apiFetch('/api/devices/settings', {
                    method: 'POST',
                    body: JSON.stringify({ key: 'it_exit_pin', value: newPin }),
                  });
                  setSettings((prev) => ({ ...prev, it_exit_pin: newPin }));
                  setMsg(`Đã tạo Mã thoát Desktop mới: ${newPin}`);
                  load();
                } catch (e: any) {
                  setMsg(`Lỗi tạo mã: ${e.message}`);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              Tạo mã 6 số mới
            </button>
          </div>
        </div>
      )}

      {/* Password Reset Requests (IT Helpdesk) */}
      {isItOrAdmin && resetReqs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">Yêu Cầu Cấp Lại Mật Khẩu</h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Tài khoản</th>
                <th className="px-4 py-2.5">Đối chiếu SĐT / CCCD</th>
                <th className="px-4 py-2.5">IP / Máy yêu cầu</th>
                <th className="px-4 py-2.5">Trạng thái</th>
                <th className="px-4 py-2.5">MK Tạm (Gửi tự động về màn hình Quên MK)</th>
                <th className="px-4 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {resetReqs.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-slate-900">{r.username}</div>
                    {r.userFullName && (
                      <div className="text-[11px] text-slate-500">
                        {r.userFullName} ({r.userEmployeeCode})
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-mono text-slate-700">
                      NV nhập: <b>{r.verificationInfo || '-'}</b>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      Hồ sơ: SĐT {r.userPhone || '-'} | CCCD *{r.userCccdLast4 || '----'}
                    </div>
                    <span
                      className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        r.verifiedMatch ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {r.verifiedMatch ? 'Khớp hồ sơ' : 'Chưa khớp'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-500">{r.requestIp} ({r.requestHostname || '-'})</td>
                  <td className="px-4 py-2.5">{r.status}</td>
                  <td className="px-4 py-2.5">
                    {r.tempPassword ? (
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-blue-700">{r.tempPassword}</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(
                                `Tài khoản: ${r.username}\nMật khẩu tạm 1 lần: ${r.tempPassword}`,
                              );
                              setMsg(`Đã copy MK tạm của ${r.username}`);
                            }}
                            className="text-[10px] text-blue-600 hover:underline font-semibold"
                          >
                            Copy
                          </button>
                        </div>
                        <div className="text-[10px] text-slate-500">Đã trả về màn hình Quên MK của NV (15p)</div>
                      </div>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {r.status === 'PENDING' && (
                      <button
                        onClick={() => handleApproveReset(r.id)}
                        className="px-2.5 py-1 rounded bg-blue-600 text-white font-semibold"
                      >
                        Cấp MK tạm
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Device Change Requests */}
      {isItOrAdmin && deviceReqs.filter((d) => d.status === 'PENDING').length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">Yêu Cầu Đổi Máy Tính / Chỗ Ngồi</h3>
          </div>
          <table className="w-full text-left text-xs">
            <tbody className="divide-y divide-slate-100">
              {deviceReqs
                .filter((d) => d.status === 'PENDING')
                .map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2.5 font-semibold">{d.hostname}</td>
                    <td className="px-4 py-2.5 font-mono">{d.ipAddress}</td>
                    <td className="px-4 py-2.5 text-right space-x-1">
                      <button
                        onClick={() => handleReviewDeviceChange(d.id, true)}
                        className="p-1.5 rounded bg-emerald-50 text-emerald-700"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleReviewDeviceChange(d.id, false)}
                        className="p-1.5 rounded bg-red-50 text-red-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {/* LAN Devices Inventory */}
      {isItOrAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <Monitor className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">Quản Trị Thiết Bị Mạng LAN</h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Tên máy</th>
                <th className="px-4 py-2.5">Nhân viên gắn</th>
                <th className="px-4 py-2.5">IP LAN</th>
                <th className="px-4 py-2.5">Trạng thái</th>
                <th className="px-4 py-2.5 text-right">Điều khiển</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {devices.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2.5 font-semibold">{d.hostname}</td>
                  <td className="px-4 py-2.5">{d.user?.fullName || '-'}</td>
                  <td className="px-4 py-2.5 font-mono">{d.lastIp}</td>
                  <td className="px-4 py-2.5">
                    {d.isLocked ? (
                      <span className="text-red-600 font-semibold">Đã khóa</span>
                    ) : (
                      <span className="text-emerald-600 font-semibold">Hoạt động</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right space-x-2">
                    {d.userId && (
                      <>
                        <button
                          onClick={() => setRemoteTarget({ userId: d.userId, name: `${d.user?.fullName} (${d.hostname})` })}
                          className="px-2 py-1 rounded bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 inline-flex items-center gap-1"
                          title="Xem & Điều khiển từ xa"
                        >
                          <ScreenShare className="w-3 h-3" /> Điều khiển
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm(`Gỡ liên kết nhân viên khỏi máy ${d.hostname}?`)) return;
                            try {
                              await apiFetch(`/api/devices/${d.id}/unbind`, { method: 'POST' });
                              setMsg(`Đã gỡ gắn nhân viên khỏi máy ${d.hostname}`);
                              load();
                            } catch (e: any) {
                              setMsg(`Lỗi gỡ nhân viên: ${e.message}`);
                            }
                          }}
                          className="px-2 py-1 rounded border border-slate-300 text-slate-600 hover:bg-red-50 hover:text-red-600 inline-flex items-center gap-1"
                          title="Gỡ liên kết nhân viên khỏi máy này"
                        >
                          Gỡ NV
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => handleWol(d.id)}
                      className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-50 inline-flex items-center gap-1"
                      title="Wake-on-LAN"
                    >
                      <Power className="w-3 h-3" /> Bật máy
                    </button>
                    <button
                      onClick={() => handleToggleLock(d.id, !d.isLocked)}
                      className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      {d.isLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                      {d.isLocked ? 'Mở khóa' : 'Khóa'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Company Assets (IT / HR / Admin) */}
      {canViewAssets && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <Laptop className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">Quản Lý Tài Sản & Thiết Bị Bàn Giao</h3>
          </div>
          {isItOrAdmin && (
            <form onSubmit={handleCreateAsset} className="grid grid-cols-1 md:grid-cols-6 gap-2.5">
              <input
                required
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value)}
                placeholder="Mã TS (VD: TS-001)"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <input
                required
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                placeholder="Tên thiết bị (VD: Dell Latitude 5430)"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <input
                value={assetSerial}
                onChange={(e) => setAssetSerial(e.target.value)}
                placeholder="Số Serial (tùy chọn)"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <select
                value={assetCategory}
                onChange={(e) => setAssetCategory(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              >
                <option value="LAPTOP">Laptop</option>
                <option value="PC">PC Bàn</option>
                <option value="MONITOR">Màn hình</option>
                <option value="PHONE">Điện thoại</option>
                <option value="OTHER">Khác</option>
              </select>
              <select
                value={assetUserId}
                onChange={(e) => setAssetUserId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              >
                <option value="">-- Chưa bàn giao --</option>
                {allUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.employeeCode} - {u.fullName}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                Thêm tài sản
              </button>
            </form>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2">Mã TS</th>
                  <th className="px-4 py-2">Thiết bị</th>
                  <th className="px-4 py-2">Loại</th>
                  <th className="px-4 py-2">Người giữ</th>
                  <th className="px-4 py-2">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assets.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2 font-mono">{a.code}</td>
                    <td className="px-4 py-2 font-semibold text-slate-900">{a.name}</td>
                    <td className="px-4 py-2">{a.category}</td>
                    <td className="px-4 py-2">{a.assignedTo ? `${a.assignedTo.fullName} (${a.assignedTo.employeeCode})` : 'Trong kho'}</td>
                    <td className="px-4 py-2 font-semibold">{a.status}</td>
                  </tr>
                ))}
                {assets.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-4 text-center text-slate-400">
                      Chưa có tài sản nào được ghi nhận.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* IT Tickets */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">IT Ticket Báo Hỏng / Hỗ Trợ Kỹ Thuật</h3>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={hideResolved}
              onChange={(e) => setHideResolved(e.target.checked)}
            />
            Ẩn Ticket đã xong
          </label>
        </div>
        {!isItOrAdmin && (
        <form onSubmit={submitTicket} className="space-y-3 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Loại yêu cầu hỗ trợ</label>
              <select
                value={ticketCategory}
                onChange={(e) => setTicketCategory(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-semibold"
              >
                <option value="HARDWARE_NETWORK">Báo hỏng / Mạng LAN / Máy in</option>
                {canRequestNewUser && (
                  <option value="CREATE_USER">Xin cấp tài khoản / User NV mới</option>
                )}
                <option value="DEVICE_REQUEST">Xin cấp / Đổi thiết bị (Laptop, PC)</option>
                <option value="SOFTWARE_ACCESS">Cài đặt phần mềm / Cấp quyền</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mức độ ưu tiên</label>
              <select
                value={ticketPriority}
                onChange={(e) => setTicketPriority(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="LOW">Thấp</option>
                <option value="MEDIUM">Bình thường</option>
                <option value="HIGH">Cao (Ảnh hưởng công việc)</option>
                <option value="URGENT">Khẩn cấp</option>
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                Gửi Ticket cho IT
              </button>
            </div>
          </div>

          {ticketCategory === 'CREATE_USER' ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
              <input
                type="text"
                required
                value={newEmpName}
                onChange={(e) => setNewEmpName(e.target.value)}
                placeholder="Họ và tên nhân viên mới *"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
              <input
                type="text"
                value={newEmpPhone}
                onChange={(e) => setNewEmpPhone(e.target.value)}
                placeholder="Số điện thoại"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
              <select
                value={newEmpRole}
                onChange={(e) => setNewEmpRole(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="FIELD_SALE">Sales</option>
                <option value="STAFF">Nhân viên</option>
                <option value="LEADER">Trưởng nhóm (Leader)</option>
              </select>
              <label className="flex items-center gap-2 text-xs text-slate-700 bg-white px-3 py-2 rounded-lg border border-slate-300">
                <input
                  type="checkbox"
                  checked={newEmpExternal}
                  onChange={(e) => setNewEmpExternal(e.target.checked)}
                />
                Cho phép vào 4G/5G
              </label>
              <input
                type="text"
                value={ticketDesc}
                onChange={(e) => setTicketDesc(e.target.value)}
                placeholder="Ghi chú thêm cho IT (phòng ban, ngày nhận việc...)"
                className="md:col-span-4 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <input
                type="text"
                required
                value={ticketTitle}
                onChange={(e) => setTicketTitle(e.target.value)}
                placeholder={
                  ticketCategory === 'DEVICE_REQUEST'
                    ? 'Thiết bị cần cấp/đổi (VD: Laptop cho Sale mới...)'
                    : ticketCategory === 'SOFTWARE_ACCESS'
                      ? 'Tên phần mềm / Hệ thống cần hỗ trợ...'
                      : 'Tiêu đề sự cố (VD: Lỗi máy in tầng 2, Mất mạng LAN...)'
                }
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
              <input
                type="text"
                required
                value={ticketDesc}
                onChange={(e) => setTicketDesc(e.target.value)}
                placeholder="Mô tả chi tiết tình trạng / vị trí máy..."
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
            </div>
          )}
        </form>
        )}
        <div className="divide-y divide-slate-200 text-xs">
          {tickets
            .filter((t) => !hideResolved || t.status !== 'RESOLVED')
            .map((t) => {
            const isExpanded = expandedTicketId === t.id;
            return (
              <div key={t.id} className="py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    onClick={() => setExpandedTicketId(isExpanded ? null : t.id)}
                    className="cursor-pointer flex-1 min-w-[240px]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{t.title}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${TICKET_STATUS_BADGE[t.status] || 'bg-slate-100'}`}>
                        {t.status === 'OPEN' ? 'CHỜ TIẾP NHẬN' : t.status === 'IN_PROGRESS' ? 'ĐANG XỬ LÝ' : t.status}
                      </span>
                    </div>
                    <div className="text-slate-600 mt-0.5">{t.description}</div>
                    <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-slate-500">
                      <span>Người gửi: <b>{t.user?.fullName}</b></span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3 text-blue-600" />
                        Người xử lý:{' '}
                        <b className={t.assignedTo ? 'text-blue-700' : 'text-amber-600'}>
                          {t.assignedTo ? `${t.assignedTo.fullName} (${t.assignedTo.employeeCode})` : 'Chưa có người nhận'}
                        </b>
                      </span>
                      <span>•</span>
                      <span>{t.comments?.length || 0} phản hồi</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {['HR', 'IT_HELPDESK', 'SUPER_ADMIN'].includes(currentUser.role) &&
                      t.title.startsWith('[Cấp User Mới]') &&
                      t.status !== 'RESOLVED' && (
                        <button
                          disabled={creatingTicketId === t.id}
                          onClick={() => quickCreateUserFromTicket(t)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold"
                        >
                          {creatingTicketId === t.id ? 'Đang tạo...' : 'Tạo User & Trả kết quả'}
                        </button>
                      )}
                    {isItOrAdmin && t.status === 'OPEN' && (
                      <button
                        onClick={() => claimTicket(t.id)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                      >
                        Nhận xử lý
                      </button>
                    )}
                    {isItOrAdmin && t.status === 'IN_PROGRESS' && (
                      <button
                        onClick={() => resolveTicket(t.id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                      >
                        Hoàn tất
                      </button>
                    )}
                    {isItOrAdmin && t.userId && t.status !== 'RESOLVED' && (
                      <button
                        onClick={() => setRemoteTarget({ userId: t.userId, name: t.user?.fullName, ticketTitle: t.title })}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 font-semibold inline-flex items-center gap-1"
                      >
                        <ScreenShare className="w-3.5 h-3.5" /> Điều khiển máy
                      </button>
                    )}
                    <button
                      onClick={() => setExpandedTicketId(isExpanded ? null : t.id)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {isExpanded ? 'Thu gọn' : 'Mở & Trả lời'}
                    </button>
                    <button
                      onClick={async () => {
                        if (!confirm(`Xóa Ticket "${t.title}"?`)) return;
                        try {
                          await apiFetch(`/api/devices/tickets/${t.id}/delete`, { method: 'POST' });
                          load();
                          window.dispatchEvent(new Event('lanhr:tickets-updated'));
                        } catch (e: any) {
                          setMsg(`Lỗi xóa Ticket: ${e.message}`);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 font-semibold"
                      title="Xóa Ticket"
                    >
                      Xóa
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="ml-2 pl-4 border-l-2 border-blue-200 space-y-2 pt-1">
                    {t.comments?.length > 0 ? (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {t.comments.map((c: any) => (
                          <div key={c.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold text-slate-800">
                                {c.user?.fullName}{' '}
                                <span className="text-slate-400 font-normal">({c.user?.role})</span>
                              </span>
                              <span className="text-slate-400 font-mono">
                                {new Date(c.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <div className="text-slate-700 mt-0.5">{c.content}</div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-slate-400 italic">Chưa có phản hồi nào trên Ticket này.</div>
                    )}

                    <form onSubmit={(e) => sendTicketReply(e, t.id)} className="flex gap-2">
                      <input
                        type="text"
                        value={replyMap[t.id] || ''}
                        onChange={(e) =>
                          setReplyMap((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder="Nhập nội dung trao đổi / phản hồi Ticket..."
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                      >
                        Gửi phản hồi
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {remoteTarget && (
        <RemoteViewerModal
          targetUserId={remoteTarget.userId}
          targetName={remoteTarget.name}
          itName={currentUser.fullName}
          ticketTitle={remoteTarget.ticketTitle}
          onClose={() => setRemoteTarget(null)}
        />
      )}
    </div>
  );
}

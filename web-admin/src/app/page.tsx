'use client';

import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  LayoutDashboard,
  Inbox,
  CalendarDays,
  CalendarRange,
  MessageSquare,
  FileSpreadsheet,
  MapPin,
  Users,
  Shield,
  LogOut,
  Menu,
  Bell,
  Search,
  Download,
  X,
  Settings,
  Volume2,
} from 'lucide-react';
import { apiFetch, getSocketConfig } from '@/lib/api';
import LoginView from '@/components/LoginView';
import DashboardView from '@/components/DashboardView';
import ApprovalsView from '@/components/ApprovalsView';
import CalendarView from '@/components/CalendarView';
import ChatView from '@/components/ChatView';
import LeaveAndRequestsView from '@/components/LeaveAndRequestsView';
import PayrollAndAttendanceView from '@/components/PayrollAndAttendanceView';
import SaleCheckinView from '@/components/SaleCheckinView';
import NetworkAndItView from '@/components/NetworkAndItView';
import StaffManagementView from '@/components/StaffManagementView';

type TabKey = 'dashboard' | 'approvals' | 'calendar' | 'chat' | 'leaves' | 'payroll' | 'sale' | 'staff' | 'network';

interface NotificationItem {
  id: string;
  text: string;
  time: string;
  tab: TabKey;
  read: boolean;
}

export default function HomePage() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openTicketCount, setOpenTicketCount] = useState(0);
  const [pendingLeaveCount, setPendingLeaveCount] = useState(0);
  const [pendingUserReqCount, setPendingUserReqCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const activeTabRef = useRef<TabKey>('dashboard');
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const [toastMsg, setToastMsg] = useState<{ text: string; tab: TabKey } | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [checkedInToday, setCheckedInToday] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [soundStyle, setSoundStyle] = useState<'chime' | 'pop' | 'bell' | 'urgent'>('chime');
  const [osNotifyEnabled, setOsNotifyEnabled] = useState(true);
  const soundEnabledRef = useRef(true);
  const soundStyleRef = useRef<'chime' | 'pop' | 'bell' | 'urgent'>('chime');
  const osNotifyEnabledRef = useRef(true);
  const [reqNewUsername, setReqNewUsername] = useState('');
  const [reqCurrentPw, setReqCurrentPw] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [reqMsg, setReqMsg] = useState('');
  const [reqErr, setReqErr] = useState('');
  const [myUnameReqs, setMyUnameReqs] = useState<any[]>([]);
  const [agentVersion, setAgentVersion] = useState<string | null>(null);
  const [latestAgentVersion, setLatestAgentVersion] = useState<string | null>(null);
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwErr, setPwErr] = useState('');

  const refreshTodayCheckin = (u: any = user) => {
    if (!u) return;
    const now = new Date();
    const m = now.getMonth() + 1;
    const y = now.getFullYear();
    const todayStr = `${y}-${String(m).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    apiFetch(`/api/attendance/logs?month=${m}&year=${y}`)
      .then((logs: any[]) => {
        const myToday = Array.isArray(logs)
          ? logs.find((l: any) => l.userId === u.id && l.date === todayStr)
          : null;
        setCheckedInToday(!!myToday?.checkInAt);
      })
      .catch(() => {});
  };

  const refreshTicketBadge = (u: any = user) => {
    if (!u || !['IT_HELPDESK', 'SUPER_ADMIN'].includes(u.role)) {
      setOpenTicketCount(0);
      return;
    }
    apiFetch('/api/devices/tickets')
      .then((list: any[]) => {
        setOpenTicketCount(list.filter((t) => t.status === 'OPEN').length);
      })
      .catch(() => {});
  };

  const refreshHrBadges = (u: any) => {
    if (!u) return;
    const targetStatus =
      u.role === 'LEADER' ? 'PENDING_LEADER' : ['HR', 'SUPER_ADMIN'].includes(u.role) ? 'PENDING_HR' : null;
    if (targetStatus) {
      Promise.all([
        apiFetch('/api/hr/leave-requests').catch(() => []),
        apiFetch('/api/hr/time-corrections').catch(() => []),
      ]).then(([leaves, corrections]) => {
        const countL = leaves.filter((r: any) => r.status === targetStatus).length;
        const countC = corrections.filter((r: any) => r.status === targetStatus).length;
        setPendingLeaveCount(countL + countC);
      });
    }
    if (['HR', 'SUPER_ADMIN'].includes(u.role)) {
      apiFetch('/api/hr/user-requests')
        .then((reqs: any[]) => setPendingUserReqCount(reqs.filter((r) => r.status === 'PENDING').length))
        .catch(() => {});
    }
  };

  const playSoundByStyle = (style: 'chime' | 'pop' | 'bell' | 'urgent') => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const playTone = (freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.08) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
        gain.gain.setValueAtTime(vol, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + dur);
      };
      if (style === 'pop') {
        playTone(660, 0, 0.08, 'sine', 0.07);
      } else if (style === 'bell') {
        playTone(1046, 0, 0.25, 'triangle', 0.1);
        playTone(1318, 0.14, 0.28, 'triangle', 0.09);
      } else if (style === 'urgent') {
        playTone(920, 0, 0.1, 'square', 0.05);
        playTone(920, 0.14, 0.1, 'square', 0.05);
        playTone(1180, 0.28, 0.16, 'square', 0.06);
      } else {
        playTone(880, 0, 0.12);
        playTone(1174, 0.1, 0.16);
      }
    } catch {}
  };

  useEffect(() => {
    if (!user) return;
    try {
      const raw = localStorage.getItem(`corpnet_prefs_${user.id}`);
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p.soundEnabled === 'boolean') {
          setSoundEnabled(p.soundEnabled);
          soundEnabledRef.current = p.soundEnabled;
        }
        if (p.soundStyle) {
          setSoundStyle(p.soundStyle);
          soundStyleRef.current = p.soundStyle;
        }
        if (typeof p.osNotifyEnabled === 'boolean') {
          setOsNotifyEnabled(p.osNotifyEnabled);
          osNotifyEnabledRef.current = p.osNotifyEnabled;
        }
      }
    } catch {}
    refreshTicketBadge(user);
    refreshHrBadges(user);
    refreshTodayCheckin(user);
    const checkAgentUpdate = async () => {
      try {
        const agent = (window as any).lanHrAgent;
        if (!agent?.getAppVersion) return;
        const curVer = await agent.getAppVersion();
        setAgentVersion(curVer);
        const r = await fetch(`/agent-dist/latest.json?t=${Date.now()}`);
        if (r.ok) {
          const meta = await r.json();
          if (meta?.version) setLatestAgentVersion(meta.version);
        }
      } catch {}
    };
    checkAgentUpdate();
    const updateTimer = setInterval(checkAgentUpdate, 5 * 60 * 1000);
    const chatHeartbeat = setInterval(() => {
      apiFetch('/api/chat/sync')
        .then((data: any) => {
          const m = data?.latestIncoming;
          if (!m || !m.id || m.senderId === user.id) return;
          if (seenMsgIdsRef.current.has(m.id)) return;
          seenMsgIdsRef.current.add(m.id);
          if (activeTabRef.current !== 'chat' || document.hidden) {
            const preview = m.messageType === 'STICKER' ? '[Sticker]' : m.content || 'Tin nhắn mới';
            setUnreadChatCount((c) => {
              const next = c + 1;
              document.title = `(${next}) CorpNet Workspace`;
              return next;
            });
            pushNotif(`${m.sender?.fullName || 'Đồng nghiệp'}: ${preview}`, 'chat');
          }
        })
        .catch(() => {});
    }, 2500);
    const onLocalTicketRefresh = () => refreshTicketBadge(user);
    window.addEventListener('lanhr:tickets-updated', onLocalTicketRefresh);
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });

    const playNotifySound = () => {
      if (!soundEnabledRef.current) return;
      playSoundByStyle(soundStyleRef.current);
    };

    const pushNotif = (text: string, tab: TabKey) => {
      playNotifySound();
      setToastMsg({ text, tab });
      try {
        const agent = (window as any).lanHrAgent;
        if (osNotifyEnabledRef.current && agent?.showOsNotification) {
          agent.showOsNotification({ title: 'CorpNet Workspace', body: text });
        }
      } catch {}
      setNotifications((prev) => [
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text,
          time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          tab,
          read: false,
        },
        ...prev.slice(0, 19),
      ]);
      setTimeout(() => setToastMsg(null), 6000);
    };

    socket.on('new_message', (m: any) => {
      if (!m || m.senderId === user.id) return;
      if (m.id) {
        if (seenMsgIdsRef.current.has(m.id)) return;
        seenMsgIdsRef.current.add(m.id);
        if (seenMsgIdsRef.current.size > 200) {
          const first = seenMsgIdsRef.current.values().next().value;
          if (first) seenMsgIdsRef.current.delete(first);
        }
      }
      const preview = m.messageType === 'STICKER' ? '[Sticker]' : m.content || 'Tin nhắn mới';
      if (activeTabRef.current !== 'chat' || document.hidden) {
        setUnreadChatCount((c) => {
          const next = c + 1;
          document.title = `(${next}) CorpNet Workspace`;
          return next;
        });
        pushNotif(`${m.sender?.fullName || 'Đồng nghiệp'}: ${preview}`, 'chat');
      }
    });

    socket.on('ticket_created', (t: any) => {
      refreshTicketBadge(user);
      if (['IT_HELPDESK', 'SUPER_ADMIN'].includes(user.role)) {
        pushNotif(`Ticket mới từ ${t.user?.fullName || 'Nhân viên'}: ${t.title}`, 'network');
      }
    });

    socket.on('ticket_updated', (t: any) => {
      refreshTicketBadge(user);
      if (t?.title && t?.status && (t.userId === user.id || ['IT_HELPDESK', 'SUPER_ADMIN'].includes(user.role))) {
        const assignee = t.assignedTo?.fullName ? ` (${t.assignedTo.fullName} phụ trách)` : '';
        pushNotif(`Cập nhật Ticket "${t.title}": ${t.status}${assignee}`, 'network');
      }
    });

    socket.on('hr_request_created', (ev: any) => {
      refreshHrBadges(user);
      if (ev.kind === 'USER_CREATION' && ['HR', 'SUPER_ADMIN'].includes(user.role)) {
        pushNotif(`Yêu cầu cấp user mới: ${ev.fullName}`, 'staff');
      } else if (ev.kind === 'USERNAME_CHANGE' && user.role === 'SUPER_ADMIN') {
        pushNotif(`Yêu cầu đổi tên đăng nhập: ${ev.currentUsername} → ${ev.newUsername}`, 'approvals');
      } else if (
        (ev.kind === 'LEAVE' || ev.kind === 'TIME_CORRECTION') &&
        ((user.role === 'LEADER' && ev.status === 'PENDING_LEADER' && ev.departmentId === user.departmentId) ||
          (['HR', 'SUPER_ADMIN'].includes(user.role) && ev.status === 'PENDING_HR'))
      ) {
        const label = ev.kind === 'LEAVE' ? 'Đơn xin nghỉ / gặp khách' : 'Yêu cầu sửa giờ công';
        pushNotif(`${label} mới từ ${ev.fullName}`, 'leaves');
      }
    });

    socket.on('hr_request_updated', (ev: any) => {
      refreshHrBadges(user);
      if (['HR', 'SUPER_ADMIN'].includes(user.role) && ev.status === 'PENDING_HR') {
        const label = ev.kind === 'LEAVE' ? 'Đơn nghỉ phép' : 'Yêu cầu sửa giờ';
        pushNotif(`${label} của ${ev.fullName} đã qua Leader, chờ HR duyệt`, 'leaves');
      } else if (ev.userId === user.id || ev.requestedById === user.id) {
        if (ev.kind === 'USERNAME_CHANGE') {
          apiFetch('/api/auth/me').then(setUser).catch(() => {});
          pushNotif(
            `Yêu cầu đổi tên đăng nhập (${ev.newUsername}): ${ev.status === 'APPROVED' ? 'ĐÃ ĐƯỢC DEV DUYỆT' : 'BỊ TỪ CHỐI'}`,
            'dashboard',
          );
          return;
        }
        const statusText =
          ev.status === 'APPROVED' ? 'ĐÃ ĐƯỢC DUYỆT' : ev.status === 'REJECTED' ? 'BỊ TỪ CHỐI' : 'ĐÃ CHUYỂN HR DUYỆT';
        pushNotif(`Yêu cầu của bạn (${ev.fullName || 'Hồ sơ'}): ${statusText}`, ev.kind === 'USER_CREATION' ? 'staff' : 'leaves');
      }
    });

    socket.on('attendance_updated', (ev: any) => {
      if (ev?.userId === user.id) {
        apiFetch('/api/auth/me').then(setUser).catch(() => {});
        refreshTodayCheckin(user);
      }
    });

    socket.on('proactive_nudge', (ev: any) => {
      if (ev?.targetUserId === user.id) {
        pushNotif(`${ev.title}: ${ev.body}`, 'dashboard');
      }
    });

    return () => {
      clearInterval(updateTimer);
      clearInterval(chatHeartbeat);
      window.removeEventListener('lanhr:tickets-updated', onLocalTicketRefresh);
      socket.disconnect();
    };
  }, [user?.id]);

  useEffect(() => {
    activeTabRef.current = activeTab;
    if (activeTab === 'chat') {
      setUnreadChatCount(0);
      document.title = 'CorpNet Workspace';
    }
  }, [activeTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
        setCmdQuery('');
      }
      if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autoToken = params.get('autoToken');
    if (autoToken) {
      localStorage.setItem('lan_hr_token', autoToken);
      window.history.replaceState({}, '', window.location.pathname);
    }
    const token = autoToken || localStorage.getItem('lan_hr_token');
    if (!token) {
      setLoading(false);
      return;
    }
    apiFetch('/api/auth/me')
      .then((u) => {
        setUser(u);
        setActiveTab('dashboard');
      })
      .catch(() => localStorage.removeItem('lan_hr_token'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300 text-sm">
        Đang tải hệ thống CorpNet Workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onSuccess={(u) => {
          setUser(u);
          setActiveTab('dashboard');
        }}
      />
    );
  }

  // Dynamic RBAC Navigation Tabs
  const isBasicStaff = ['STAFF', 'FIELD_SALE'].includes(user.role);
  const navItems: { key: TabKey; label: string; icon: any; roles: string[] }[] = [
    {
      key: 'dashboard',
      label: 'Tổng Quan',
      icon: LayoutDashboard,
      roles: ['SUPER_ADMIN', 'IT_HELPDESK', 'HR', 'LEADER', 'STAFF', 'FIELD_SALE'],
    },
    {
      key: 'approvals',
      label: 'Hộp Thư Phê Duyệt',
      icon: Inbox,
      roles: ['SUPER_ADMIN', 'HR', 'LEADER', 'IT_HELPDESK'],
    },
    {
      key: 'calendar',
      label: 'Lịch Công Ty',
      icon: CalendarRange,
      roles: ['SUPER_ADMIN', 'IT_HELPDESK', 'HR', 'LEADER', 'STAFF', 'FIELD_SALE'],
    },
    {
      key: 'chat',
      label: 'Chat Nội Bộ',
      icon: MessageSquare,
      roles: ['SUPER_ADMIN', 'IT_HELPDESK', 'HR', 'LEADER', 'STAFF', 'FIELD_SALE'],
    },
    {
      key: 'sale',
      label: ['FIELD_SALE', 'LEADER'].includes(user.role) ? 'Check-in Sales / QR' : 'Check-in / Quét QR',
      icon: MapPin,
      roles: ['SUPER_ADMIN', 'LEADER', 'HR', 'IT_HELPDESK', 'FIELD_SALE', 'STAFF'],
    },
    {
      key: 'leaves',
      label: 'Nghỉ Phép & Sửa Giờ',
      icon: CalendarDays,
      roles: ['SUPER_ADMIN', 'IT_HELPDESK', 'HR', 'LEADER', 'STAFF', 'FIELD_SALE'],
    },
    {
      key: 'payroll',
      label: 'Chấm Công & Lương',
      icon: FileSpreadsheet,
      roles: ['SUPER_ADMIN', 'HR', 'IT_HELPDESK', 'LEADER', 'STAFF', 'FIELD_SALE'],
    },
    {
      key: 'staff',
      label: isBasicStaff ? 'Thông Báo & Hồ Sơ' : 'Nhân Sự & Thông Báo',
      icon: Users,
      roles: ['SUPER_ADMIN', 'HR', 'LEADER', 'STAFF', 'FIELD_SALE', 'IT_HELPDESK'],
    },
    {
      key: 'network',
      label: ['IT_HELPDESK', 'SUPER_ADMIN'].includes(user.role) ? 'Mạng LAN & IT Ticket' : 'Hỗ Trợ IT & Ticket',
      icon: Shield,
      roles: ['SUPER_ADMIN', 'IT_HELPDESK', 'STAFF', 'FIELD_SALE', 'LEADER', 'HR'],
    },
  ];

  const allowedNav = navItems.filter((item) => item.roles.includes(user.role));

  const logout = () => {
    localStorage.removeItem('lan_hr_token');
    setUser(null);
    if (typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron')) {
      window.location.href = '/?desktopLogout=1';
    }
  };

  const handleForceChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr('');
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ oldPassword: oldPw, newPassword: newPw }),
      });
      setUser({ ...user, mustChangePassword: false });
      setOldPw('');
      setNewPw('');
    } catch (err: any) {
      setPwErr(err.message || 'Không thể đổi mật khẩu');
    }
  };

  if (user.mustChangePassword) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <form
          onSubmit={handleForceChangePassword}
          className="bg-white rounded-xl max-w-md w-full p-6 border border-slate-200 shadow-xl space-y-4"
        >
          <div>
            <h2 className="text-lg font-bold text-slate-900">Đổi Mật Khẩu Lần Đầu (Bắt buộc)</h2>
            <p className="text-xs text-slate-500 mt-1">
              Tài khoản <b>{user.username}</b> đang sử dụng mật khẩu tạm 1 lần. Vui lòng đổi sang mật khẩu riêng của bạn để tiếp tục.
            </p>
          </div>
          {pwErr && <div className="p-2.5 rounded bg-red-50 text-red-700 text-xs">{pwErr}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mật khẩu tạm hiện tại</label>
            <input
              type="password"
              required
              value={oldPw}
              onChange={(e) => setOldPw(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mật khẩu mới (ít nhất 6 ký tự)</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-between items-center pt-1">
            <button type="button" onClick={logout} className="text-xs text-slate-500 hover:underline">
              Đăng xuất
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
              Xác nhận đổi mật khẩu
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 flex-col bg-slate-900 text-slate-200 border-r border-slate-800">
        <div className="p-5 border-b border-slate-800">
          <div className="text-xs font-bold uppercase tracking-widest text-blue-400">
            CorpNet Workspace
          </div>
          <div className="text-sm font-bold text-white mt-1 truncate">{user.fullName}</div>
          <div className="text-[11px] text-slate-400 font-mono mt-0.5">
            {user.employeeCode} · {user.role}
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.key === 'chat' && unreadChatCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-500 text-white tabular-nums">
                    {unreadChatCount}
                  </span>
                )}
                {item.key === 'network' && openTicketCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-500 text-white tabular-nums">
                    {openTicketCount}
                  </span>
                )}
                {item.key === 'leaves' && pendingLeaveCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-500 text-white tabular-nums">
                    {pendingLeaveCount}
                  </span>
                )}
                {item.key === 'approvals' && pendingLeaveCount + pendingUserReqCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-500 text-white tabular-nums">
                    {pendingLeaveCount + pendingUserReqCount}
                  </span>
                )}
                {item.key === 'staff' && pendingUserReqCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-500 text-white tabular-nums">
                    {pendingUserReqCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-1">
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(true);
              setReqMsg('');
              setReqErr('');
              apiFetch('/api/hr/username-change-requests').then(setMyUnameReqs).catch(() => {});
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <Settings className="w-4 h-4" />
            Cài đặt & Đổi Username
          </button>
          <a
            href="/api/download-agent-zip"
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-blue-400 hover:bg-slate-800 hover:text-blue-300"
          >
            <Download className="w-4 h-4" />
            Tải App Desktop PC
          </a>
          <button
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
            Đăng xuất
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-1.5 rounded-lg border border-slate-200"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm font-bold text-slate-900">
              {allowedNav.find((n) => n.key === activeTab)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-3 text-xs relative">
            <button
              type="button"
              onClick={() => {
                setCmdOpen(true);
                setCmdQuery('');
              }}
              className="md:hidden p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
              title="Tìm nhanh"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCmdOpen(true);
                setCmdQuery('');
              }}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-500 text-xs transition"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Tìm nhanh chức năng...</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white border border-slate-200 rounded text-slate-600">
                Ctrl+K
              </kbd>
            </button>
            <span className="hidden sm:inline-block px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
              {user.department?.name || 'Toàn công ty'}
            </span>

            <button
              type="button"
              onClick={() => {
                setSettingsOpen(true);
                setReqMsg('');
                setReqErr('');
                apiFetch('/api/hr/username-change-requests').then(setMyUnameReqs).catch(() => {});
              }}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 transition"
              title="Cài đặt âm thanh & Đổi tên đăng nhập"
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Notification Bell with History */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                }}
                className="relative p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 transition"
                title="Lịch sử thông báo"
              >
                <Bell className="w-4 h-4" />
                {notifications.some((n) => !n.read) && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {notifications.filter((n) => !n.read).length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                    <span className="text-xs font-bold text-slate-800">Thông báo gần đây</span>
                    <div className="flex items-center gap-2">
                      {notifications.length > 0 && (
                        <button
                          onClick={() => setNotifications([])}
                          className="text-[11px] text-slate-500 hover:text-red-600"
                        >
                          Xóa hết
                        </button>
                      )}
                      <button onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-slate-600">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-400">
                        Chưa có thông báo mới trong phiên làm việc này
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            setActiveTab(n.tab);
                            setNotifOpen(false);
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition"
                        >
                          <div className="text-xs text-slate-800 font-medium">{n.text}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{n.time}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={logout}
              className="md:hidden text-slate-500 hover:text-red-600 font-semibold"
            >
              Thoát
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-slate-900 text-white p-3 space-y-1">
            {allowedNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    setActiveTab(item.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                    activeTab === item.key ? 'bg-blue-600' : 'text-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Mobile Bottom Navigation Bar (Check-in Center Button) */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1 py-1.5 grid grid-cols-5 items-end shadow-lg">
          {/* 1. Tổng Quan */}
          <button
            onClick={() => {
              setActiveTab('dashboard');
              setMobileMenuOpen(false);
            }}
            className={`relative flex flex-col items-center gap-0.5 py-1 rounded-lg text-[10px] font-semibold transition ${
              activeTab === 'dashboard' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span>Tổng quan</span>
          </button>

          {/* 2. Chat Nội Bộ */}
          <button
            onClick={() => {
              setActiveTab('chat');
              setMobileMenuOpen(false);
            }}
            className={`relative flex flex-col items-center gap-0.5 py-1 rounded-lg text-[10px] font-semibold transition ${
              activeTab === 'chat' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span>Chat</span>
            {unreadChatCount > 0 && (
              <span className="absolute top-0 right-2 px-1 min-w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadChatCount}
              </span>
            )}
          </button>

          {/* 3. CENTER: Check-in (Red if not checked in, Green when checked in) */}
          <button
            onClick={() => {
              setActiveTab('sale');
              setMobileMenuOpen(false);
            }}
            className="flex flex-col items-center -mt-5"
          >
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center shadow-lg ring-4 ring-white transition-all ${
                checkedInToday
                  ? 'bg-emerald-600 text-white shadow-emerald-500/35'
                  : 'bg-red-600 text-white shadow-red-500/35'
              } ${activeTab === 'sale' ? 'scale-105' : ''}`}
            >
              <MapPin className="w-5 h-5" />
            </div>
            <span
              className={`text-[10px] font-bold mt-0.5 ${
                checkedInToday ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {checkedInToday ? 'Đã Check' : 'Check-in'}
            </span>
          </button>

          {/* 4. Nghỉ phép / Phê duyệt */}
          {(() => {
            const fourthTab: TabKey = allowedNav.some((n) => n.key === 'approvals') ? 'approvals' : 'leaves';
            const badge =
              fourthTab === 'approvals' ? pendingLeaveCount + pendingUserReqCount : pendingLeaveCount;
            const Icon = fourthTab === 'approvals' ? Inbox : CalendarDays;
            return (
              <button
                onClick={() => {
                  setActiveTab(fourthTab);
                  setMobileMenuOpen(false);
                }}
                className={`relative flex flex-col items-center gap-0.5 py-1 rounded-lg text-[10px] font-semibold transition ${
                  activeTab === fourthTab ? 'text-blue-600' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{fourthTab === 'approvals' ? 'Phê duyệt' : 'Nghỉ phép'}</span>
                {badge > 0 && (
                  <span className="absolute top-0 right-2 px-1 min-w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {badge}
                  </span>
                )}
              </button>
            );
          })()}

          {/* 5. Thêm */}
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className={`flex flex-col items-center gap-0.5 py-1 rounded-lg text-[10px] font-semibold ${
              mobileMenuOpen ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span>Thêm</span>
          </button>
        </nav>

        <main className="flex-1 p-4 lg:p-6 overflow-y-auto pb-20 md:pb-6">
          {agentVersion && latestAgentVersion && agentVersion !== latestAgentVersion && (
            <div className="mb-4 p-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 shrink-0" />
                <span>
                  Đã có phiên bản mới <b>CorpNet Desktop Agent v{latestAgentVersion}</b> (máy bạn đang chạy{' '}
                  <span className="font-mono">v{agentVersion}</span>).
                </span>
              </div>
              <button
                type="button"
                onClick={() => (window as any).lanHrAgent?.checkForUpdate?.()}
                className="px-3.5 py-1.5 rounded-lg bg-white text-blue-700 hover:bg-blue-50 font-bold shadow-xs"
              >
                Cập nhật ngay
              </button>
            </div>
          )}
          {toastMsg && (
            <div
              onClick={() => {
                setActiveTab(toastMsg.tab);
                setToastMsg(null);
              }}
              className="fixed top-4 right-4 z-50 cursor-pointer bg-slate-900 text-white border border-blue-500/40 px-4 py-3 rounded-xl shadow-xl flex items-center gap-2.5 text-xs font-semibold max-w-sm"
            >
              <Bell className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{toastMsg.text}</span>
            </div>
          )}
          {activeTab === 'dashboard' && <DashboardView currentUser={user} onNavigate={(t: any) => setActiveTab(t)} />}
          {activeTab === 'approvals' && <ApprovalsView currentUser={user} />}
          {activeTab === 'calendar' && <CalendarView currentUser={user} />}
          {activeTab === 'chat' && <ChatView currentUser={user} />}
          {activeTab === 'leaves' && <LeaveAndRequestsView currentUser={user} />}
          {activeTab === 'payroll' && <PayrollAndAttendanceView currentUser={user} />}
          {activeTab === 'sale' && <SaleCheckinView currentUser={user} />}
          {activeTab === 'staff' && <StaffManagementView currentUser={user} />}
          {activeTab === 'network' && <NetworkAndItView currentUser={user} />}
        </main>

        {/* Personal Settings & Username Change Modal */}
        {settingsOpen && (
          <div
            onClick={() => setSettingsOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-2">
                  <Settings className="w-4 h-4 text-slate-700" />
                  <h3 className="text-sm font-bold text-slate-900">Cài Đặt Cá Nhân & Tài Khoản</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-5 overflow-y-auto text-xs">
                {/* Sound & Notification Preferences */}
                <div className="space-y-3">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Volume2 className="w-4 h-4 text-blue-600" /> Âm thanh & Thông báo
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="font-medium text-slate-700">Bật âm thanh khi có tin nhắn / thông báo mới</span>
                      <input
                        type="checkbox"
                        checked={soundEnabled}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setSoundEnabled(v);
                          soundEnabledRef.current = v;
                          localStorage.setItem(
                            `corpnet_prefs_${user.id}`,
                            JSON.stringify({ soundEnabled: v, soundStyle, osNotifyEnabled }),
                          );
                        }}
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="font-medium text-slate-700">Hiện popup thông báo Windows (App Desktop)</span>
                      <input
                        type="checkbox"
                        checked={osNotifyEnabled}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setOsNotifyEnabled(v);
                          osNotifyEnabledRef.current = v;
                          localStorage.setItem(
                            `corpnet_prefs_${user.id}`,
                            JSON.stringify({ soundEnabled, soundStyle, osNotifyEnabled: v }),
                          );
                        }}
                      />
                    </label>
                    <div className="flex items-center gap-2 pt-1">
                      <select
                        value={soundStyle}
                        onChange={(e) => {
                          const st = e.target.value as 'chime' | 'pop' | 'bell' | 'urgent';
                          setSoundStyle(st);
                          soundStyleRef.current = st;
                          localStorage.setItem(
                            `corpnet_prefs_${user.id}`,
                            JSON.stringify({ soundEnabled, soundStyle: st, osNotifyEnabled }),
                          );
                          playSoundByStyle(st);
                        }}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                      >
                        <option value="chime">Chuông đôi mặc định (Ting-ting)</option>
                        <option value="pop">Nhẹ nhàng (Pop)</option>
                        <option value="bell">Chuông ngân rõ (Bell)</option>
                        <option value="urgent">Khẩn cấp (Nhịp nhanh)</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => playSoundByStyle(soundStyle)}
                        className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                      >
                        Nghe thử
                      </button>
                    </div>
                  </div>
                </div>

                {agentVersion && (
                  <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-blue-900">Phiên bản Desktop Agent: v{agentVersion}</div>
                      <div className="text-[11px] text-blue-700 mt-0.5">
                        {latestAgentVersion && latestAgentVersion !== agentVersion
                          ? `Có bản mới v${latestAgentVersion} sẵn sàng cài đặt.`
                          : 'Ứng dụng tự động kiểm tra bản mới từ Server.'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await (window as any).lanHrAgent?.checkForUpdate?.();
                        if (res?.status === 'up_to_date') {
                          alert(`Bạn đang dùng phiên bản mới nhất (v${agentVersion}).`);
                        } else if (res?.status === 'error') {
                          alert(res.message || 'Không kiểm tra được bản cập nhật.');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold shrink-0"
                    >
                      Kiểm tra cập nhật
                    </button>
                  </div>
                )}

                {/* Request Username Change */}
                <div className="space-y-3 pt-3 border-t border-slate-200">
                  <div>
                    <div className="font-bold text-slate-900">Xin đổi tên đăng nhập (Cần Dev duyệt)</div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Tên đăng nhập hiện tại: <b className="font-mono text-blue-700">{user.username}</b>. Bắt buộc nhập lại mật khẩu hiện tại để xác thực.
                    </p>
                  </div>
                  {reqMsg && <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">{reqMsg}</div>}
                  {reqErr && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold">{reqErr}</div>}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setReqMsg('');
                      setReqErr('');
                      try {
                        await apiFetch('/api/hr/username-change-requests', {
                          method: 'POST',
                          body: JSON.stringify({
                            newUsername: reqNewUsername.trim().toLowerCase(),
                            password: reqCurrentPw,
                            reason: reqReason.trim() || undefined,
                          }),
                        });
                        setReqNewUsername('');
                        setReqCurrentPw('');
                        setReqReason('');
                        setReqMsg('Đã gửi yêu cầu đổi tên đăng nhập tới Dev Admin duyệt!');
                        apiFetch('/api/hr/username-change-requests').then(setMyUnameReqs).catch(() => {});
                      } catch (err: any) {
                        setReqErr(err.message || 'Không thể gửi yêu cầu');
                      }
                    }}
                    className="space-y-2.5"
                  >
                    <input
                      required
                      placeholder="Tên đăng nhập mới muốn đổi (VD: hieu.sale)"
                      value={reqNewUsername}
                      onChange={(e) => setReqNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                    />
                    <input
                      required
                      type="password"
                      placeholder="Nhập lại mật khẩu hiện tại để xác nhận *"
                      value={reqCurrentPw}
                      onChange={(e) => setReqCurrentPw(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                    <input
                      placeholder="Lý do đổi tên (tùy chọn)"
                      value={reqReason}
                      onChange={(e) => setReqReason(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                    >
                      Gửi yêu cầu đổi Username tới Dev
                    </button>
                  </form>

                  {myUnameReqs.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-bold text-slate-600">Lịch sử yêu cầu đổi Username:</div>
                      {myUnameReqs.slice(0, 5).map((r) => (
                        <div key={r.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                          <span className="font-mono">
                            {r.currentUsername} → <b>{r.newUsername}</b>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              r.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-700'
                                : r.status === 'REJECTED'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {r.status === 'APPROVED' ? 'Đã duyệt' : r.status === 'REJECTED' ? 'Từ chối' : 'Chờ Dev duyệt'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Ctrl+K Command Palette */}
        {cmdOpen && (
          <div
            onClick={() => setCmdOpen(false)}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden"
            >
              <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  autoFocus
                  type="text"
                  value={cmdQuery}
                  onChange={(e) => setCmdQuery(e.target.value)}
                  placeholder="Gõ tên màn hình hoặc chức năng (VD: Lịch, Phê duyệt, Lương, Ticket)..."
                  className="flex-1 text-sm outline-none bg-transparent text-slate-900"
                />
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 rounded text-slate-500">ESC</kbd>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 p-2">
                {allowedNav
                  .filter((n) =>
                    !cmdQuery.trim()
                      ? true
                      : n.label.toLowerCase().includes(cmdQuery.trim().toLowerCase()),
                  )
                  .map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.key}
                        onClick={() => {
                          setActiveTab(item.key);
                          setCmdOpen(false);
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-blue-50 text-left text-xs font-semibold text-slate-800 transition"
                      >
                        <Icon className="w-4 h-4 text-blue-600" />
                        <span className="flex-1">{item.label}</span>
                        <span className="text-[10px] text-slate-400">Đi tới</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

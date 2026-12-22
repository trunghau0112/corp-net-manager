'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { UserPlus, UserX, RotateCcw, Megaphone, CheckCircle2, Check, X, Globe, ShieldAlert, FolderOpen, Upload, Trash2, History } from 'lucide-react';
import { apiFetch, getApiBase, getSocketConfig } from '@/lib/api';

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Dev / Super Admin',
  IT_HELPDESK: 'IT / Helpdesk',
  HR: 'HR Nhân sự',
  LEADER: 'Trưởng nhóm (Leader)',
  STAFF: 'Nhân viên',
  FIELD_SALE: 'Sales',
};

export default function StaffManagementView({ currentUser }: { currentUser: any }) {
  const [users, setUsers] = useState<any[]>([]);
  const [userFilter, setUserFilter] = useState<'ACTIVE' | 'LOCKED' | 'ALL'>('ACTIVE');
  const [staffSearch, setStaffSearch] = useState('');
  const [staffDeptFilter, setStaffDeptFilter] = useState('');
  const [depts, setDepts] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [userRequests, setUserRequests] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [hideProcessedReq, setHideProcessedReq] = useState(false);
  const [msg, setMsg] = useState('');
  const [subTab, setSubTab] = useState<'STAFF' | 'REQUESTS' | 'ANNOUNCEMENTS' | 'AUDIT'>('STAFF');
  const [drawerTab, setDrawerTab] = useState<'INFO' | 'DOCS'>('DOCS');

  // Edit Employee Modal
  const [editUser, setEditUser] = useState<any>(null);
  const [editForm, setEditForm] = useState({ fullName: '', username: '', phone: '', cccdLast4: '', role: 'STAFF', departmentId: '' });
  const [resetResult, setResetResult] = useState<{ username: string; tempPassword: string } | null>(null);
  const [copiedPwId, setCopiedPwId] = useState<string | null>(null);
  const [drawerErr, setDrawerErr] = useState('');

  // Employee Documents Modal
  const [docUser, setDocUser] = useState<any>(null);
  const [docs, setDocs] = useState<any[]>([]);
  const [docType, setDocType] = useState('CV');
  const [docTitle, setDocTitle] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Create user form (HR/Admin)
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    employeeCode: '',
    username: '',
    fullName: '',
    phone: '',
    cccdLast4: '',
    role: 'STAFF',
    departmentId: '',
    allowExternalAccess: false,
  });

  // Leader request new user form
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [reqForm, setReqForm] = useState({
    fullName: '',
    phone: '',
    role: 'FIELD_SALE',
    allowExternalAccess: true,
    note: '',
  });

  // Announcement form
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');

  const isHrOrAdmin = ['HR', 'SUPER_ADMIN'].includes(currentUser.role);
  const isItOrAdmin = ['IT_HELPDESK', 'SUPER_ADMIN'].includes(currentUser.role);
  const isLeader = currentUser.role === 'LEADER';
  const isBasicStaff = ['STAFF', 'FIELD_SALE'].includes(currentUser.role);

  const load = async (filterOverride?: 'ACTIVE' | 'LOCKED' | 'ALL') => {
    const f = filterOverride || userFilter;
    const activeParam = f === 'LOCKED' ? 'false' : f === 'ALL' ? 'all' : 'true';
    try {
      const [u, d, a] = await Promise.all([
        apiFetch(`/api/hr/users?activeOnly=${activeParam}`),
        apiFetch('/api/hr/departments'),
        apiFetch('/api/chat/announcements'),
      ]);
      setUsers(u);
      setDepts(d);
      setAnnouncements(a);
      if (isHrOrAdmin || isLeader) {
        apiFetch('/api/hr/user-requests').then(setUserRequests).catch(() => {});
      }
      if (['HR', 'SUPER_ADMIN', 'IT_HELPDESK'].includes(currentUser.role)) {
        apiFetch('/api/hr/audit-logs').then(setAuditLogs).catch(() => {});
      }
    } catch (e: any) {
      setMsg(`Lỗi tải dữ liệu: ${e.message}`);
    }
  };

  useEffect(() => {
    load();
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socket.on('hr_request_created', () => load());
    socket.on('hr_request_updated', () => load());
    return () => {
      socket.disconnect();
    };
  }, [userFilter]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/api/hr/users', { method: 'POST', body: JSON.stringify(form) });
      setShowCreate(false);
      setForm({
        employeeCode: '',
        username: '',
        fullName: '',
        phone: '',
        cccdLast4: '',
        role: 'STAFF',
        departmentId: '',
        allowExternalAccess: false,
      });
      setMsg('Đã tạo tài khoản nhân viên mới (Mật khẩu mặc định: 123456)');
      load();
    } catch (err: any) {
      setMsg(`Lỗi tạo nhân viên: ${err.message || 'Không thể tạo tài khoản'}`);
    }
  };

  const handleToggleExternal = async (u: any) => {
    if (!isHrOrAdmin) {
      setMsg('Chỉ HR hoặc Super Admin mới có quyền đổi chế độ 4G/5G');
      return;
    }
    try {
      const nextVal = !u.allowExternalAccess;
      await apiFetch(`/api/hr/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ allowExternalAccess: nextVal }),
      });
      setUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, allowExternalAccess: nextVal } : item)),
      );
      setMsg(`Đã ${nextVal ? 'CHO PHÉP' : 'CHẶN (Chỉ LAN)'} truy cập 4G/5G cho ${u.fullName}`);
    } catch (e: any) {
      setMsg(`Lỗi cập nhật quyền 4G/5G: ${e.message}`);
    }
  };

  const handleSubmitUserRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/hr/user-requests', {
      method: 'POST',
      body: JSON.stringify(reqForm),
    });
    setShowRequestForm(false);
    setReqForm({ fullName: '', phone: '', role: 'FIELD_SALE', allowExternalAccess: true, note: '' });
    setMsg('Đã gửi yêu cầu tạo tài khoản nhân viên mới tới HR!');
    load();
  };

  const handleReviewUserRequest = async (id: string, approve: boolean) => {
    const res = await apiFetch(`/api/hr/user-requests/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ approve }),
    });
    if (approve && res.createdUser) {
      setMsg(
        `Đã duyệt & tạo user ${res.createdUser.fullName} | Tên đăng nhập: ${res.createdUser.username} | MK 1 lần: ${res.tempPassword} (Bắt buộc đổi MK khi đăng nhập)`,
      );
    } else {
      setMsg('Đã từ chối yêu cầu tạo user');
    }
    load();
  };

  const handleOffboard = async (id: string, name: string) => {
    if (!confirm(`Xác nhận Offboarding khóa tài khoản & thiết bị của ${name}?`)) return;
    const res = await apiFetch(`/api/hr/users/${id}/offboard`, { method: 'POST' });
    setMsg(res.message);
    load();
  };

  const handleRehire = async (id: string, name: string) => {
    if (!confirm(`Mở khóa & khôi phục tài khoản cho ${name}?`)) return;
    const res = await apiFetch(`/api/hr/users/${id}/rehire`, { method: 'POST' });
    setMsg(res.message);
    load();
  };

  const handleDeleteUser = async (id: string, fullName: string, username: string) => {
    if (
      !confirm(
        `XÓA VĨNH VIỄN tài khoản "${fullName}" (${username})?\n\nLưu ý: Mọi dữ liệu chấm công, đơn từ, hồ sơ của tài khoản này sẽ bị xóa sạch và KHÔNG thể khôi phục. Nếu nhân viên nghỉ việc bình thường, hãy dùng nút "Nghỉ việc".`,
      )
    )
      return;
    try {
      const res = await apiFetch(`/api/hr/users/${id}`, { method: 'DELETE' });
      setMsg(res.message);
      load();
    } catch (e: any) {
      setMsg(`Lỗi xóa tài khoản: ${e.message}`);
    }
  };

  const openEditModal = async (u: any, tab: 'INFO' | 'DOCS' = 'INFO') => {
    setEditUser(u);
    setDocUser(u);
    setDrawerTab(tab);
    setResetResult(null);
    setDrawerErr('');
    setEditForm({
      fullName: u.fullName || '',
      username: u.username || '',
      phone: u.phone || '',
      cccdLast4: u.cccdLast4 || '',
      role: u.role || 'STAFF',
      departmentId: u.departmentId || u.department?.id || '',
    });
    setDocType('CV');
    setDocTitle('');
    setDocFile(null);
    const list = await apiFetch(`/api/hr/users/${u.id}/documents`).catch(() => []);
    setDocs(list);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = editUser || docUser;
    if (!target) return;
    setDrawerErr('');
    try {
      await apiFetch(`/api/hr/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          ...(currentUser.role === 'SUPER_ADMIN' && editForm.username.trim()
            ? { username: editForm.username.trim().toLowerCase() }
            : {}),
          phone: editForm.phone.trim() || null,
          cccdLast4: editForm.cccdLast4.trim() || null,
          role: editForm.role,
          departmentId: editForm.departmentId || null,
        }),
      });
      setMsg(`Đã cập nhật thông tin của ${editForm.fullName}`);
      setEditUser(null);
      setDocUser(null);
      load();
    } catch (err: any) {
      setDrawerErr(err.message || 'Lỗi cập nhật thông tin');
      setMsg(`Lỗi cập nhật: ${err.message}`);
    }
  };

  const openDocsModal = async (u: any) => {
    await openEditModal(u, 'DOCS');
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docUser || !docFile) return;
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append('file', docFile);
      fd.append('docType', docType);
      if (docTitle.trim()) fd.append('title', docTitle.trim());
      await apiFetch(`/api/hr/users/${docUser.id}/documents`, { method: 'POST', body: fd });
      setDocTitle('');
      setDocFile(null);
      const list = await apiFetch(`/api/hr/users/${docUser.id}/documents`);
      setDocs(list);
      load();
    } catch (err: any) {
      setMsg(`Lỗi tải hồ sơ: ${err.message}`);
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!docUser || !confirm('Xóa tệp hồ sơ này?')) return;
    await apiFetch(`/api/hr/documents/${docId}`, { method: 'DELETE' });
    const list = await apiFetch(`/api/hr/users/${docUser.id}/documents`);
    setDocs(list);
    load();
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/chat/announcements', {
      method: 'POST',
      body: JSON.stringify({ title: annTitle, content: annContent, isMandatory: true }),
    });
    setAnnTitle('');
    setAnnContent('');
    setMsg('Đã phát hành thông báo bắt buộc!');
    load();
  };

  const markAnnRead = async (id: string) => {
    await apiFetch(`/api/chat/announcements/${id}/read`, { method: 'POST' });
    load();
  };

  return (
    <div className="space-y-4">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="hover:underline">Đóng</button>
        </div>
      )}

      {/* Segmented Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white border border-slate-200 rounded-xl p-1.5">
        <button
          type="button"
          onClick={() => setSubTab('STAFF')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
            subTab === 'STAFF' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {isBasicStaff ? 'Hồ sơ cá nhân' : `Danh sách nhân sự (${users.length})`}
        </button>
        {(isHrOrAdmin || isLeader) && (
          <button
            type="button"
            onClick={() => setSubTab('REQUESTS')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              subTab === 'REQUESTS' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Yêu cầu tạo User ({userRequests.filter((r) => r.status === 'PENDING').length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab('ANNOUNCEMENTS')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
            subTab === 'ANNOUNCEMENTS' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Thông báo bắt buộc ({announcements.filter((a) => !a.hasRead).length})
        </button>
        {['HR', 'SUPER_ADMIN', 'IT_HELPDESK'].includes(currentUser.role) && (
          <button
            type="button"
            onClick={() => setSubTab('AUDIT')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              subTab === 'AUDIT' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Nhật ký hệ thống
          </button>
        )}
      </div>

      {/* Mandatory Announcements */}
      {subTab === 'ANNOUNCEMENTS' && (
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-blue-600" />
          <h3 className="text-sm font-bold text-slate-900">Thông Báo Bắt Buộc & Ký Nhận Đã Đọc</h3>
        </div>

        {['SUPER_ADMIN', 'HR', 'LEADER'].includes(currentUser.role) && (
          <form onSubmit={handleCreateAnnouncement} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Tiêu đề thông báo / Nội quy..."
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
            <input
              type="text"
              required
              value={annContent}
              onChange={(e) => setAnnContent(e.target.value)}
              placeholder="Nội dung chi tiết..."
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
              Phát hành thông báo
            </button>
          </form>
        )}

        <div className="space-y-2">
          {announcements.map((a) => (
            <div key={a.id} className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900">{a.title}</div>
                <div className="text-xs text-slate-600 mt-0.5">{a.content}</div>
                <div className="text-[11px] text-slate-400 mt-1">Đã xác nhận đọc: {a.readCount} người</div>
              </div>
              {a.hasRead ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Đã xác nhận
                </span>
              ) : (
                <button
                  onClick={() => markAnnRead(a.id)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                >
                  Tôi đã đọc & xác nhận
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Pending User Creation Requests from Leaders */}
      {subTab === 'REQUESTS' && (isHrOrAdmin || isLeader) && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Yêu Cầu Cấp Tài Khoản Nhân Viên Mới (Leader → HR)
            </h3>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideProcessedReq}
                  onChange={(e) => setHideProcessedReq(e.target.checked)}
                />
                Ẩn đã xử lý
              </label>
              <span className="text-xs text-slate-500">{userRequests.length} yêu cầu</span>
            </div>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Ngày giờ gửi</th>
                <th className="px-4 py-2.5">Họ và tên</th>
                <th className="px-4 py-2.5">SĐT</th>
                <th className="px-4 py-2.5">Vai trò xin cấp</th>
                <th className="px-4 py-2.5">4G/5G</th>
                <th className="px-4 py-2.5">Tài khoản & MK 1 lần</th>
                <th className="px-4 py-2.5">Trạng thái</th>
                {isHrOrAdmin && <th className="px-4 py-2.5 text-right">Duyệt</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {userRequests
                .filter((r) => !hideProcessedReq || r.status === 'PENDING')
                .map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                    {new Date(r.createdAt).toLocaleString('vi-VN', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{r.fullName}</td>
                  <td className="px-4 py-2.5 font-mono">{r.phone || '-'}</td>
                  <td className="px-4 py-2.5">{ROLE_LABELS[r.role] || r.role}</td>
                  <td className="px-4 py-2.5">{r.allowExternalAccess ? 'Cho phép' : 'Chỉ LAN'}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">
                    {r.createdUsername ? (
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                          User: <b>{r.createdUsername}</b> | MK: <b>{r.initialTempPassword || '123456'}</b>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              `Tài khoản: ${r.createdUsername}\nMật khẩu 1 lần: ${r.initialTempPassword || '123456'}\n(Vào đổi mật khẩu ngay ở lần đăng nhập đầu tiên)`,
                            );
                            setMsg(`Đã copy thông tin đăng nhập của ${r.fullName}`);
                          }}
                          className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-sans font-semibold"
                        >
                          Copy
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400">{r.note || '-'}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-semibold">{r.status}</td>
                  {isHrOrAdmin && (
                    <td className="px-4 py-2.5 text-right space-x-1">
                      {r.status === 'PENDING' && (
                        <>
                          <button
                            onClick={() => handleReviewUserRequest(r.id, true)}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold inline-flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" /> Duyệt & Tạo User
                          </button>
                          <button
                            onClick={() => handleReviewUserRequest(r.id, false)}
                            className="p-1.5 rounded bg-red-50 text-red-700"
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
      )}

      {/* Staff List */}
      {subTab === 'STAFF' && (
      <>
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {isBasicStaff
                ? 'Hồ Sơ Cá Nhân Của Bạn'
                : isLeader
                ? 'Nhân Sự Nhóm Của Bạn'
                : 'Danh Sách Nhân Sự Toàn Công Ty'}
            </h3>
            <p className="text-xs text-slate-500">
              {isBasicStaff ? 'Thông tin tài khoản & kho hồ sơ cá nhân' : `${users.length} nhân sự`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isBasicStaff && (
              <>
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Tìm tên, Mã NV, SĐT..."
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs w-44"
                />
                {isHrOrAdmin && (
                  <select
                    value={staffDeptFilter}
                    onChange={(e) => setStaffDeptFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="">Tất cả phòng ban</option>
                    {depts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}
            {isLeader && (
              <button
                onClick={() => setShowRequestForm(!showRequestForm)}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Xin HR cấp user NV mới
              </button>
            )}
            {isHrOrAdmin && (
              <button
                onClick={() => setShowCreate(!showCreate)}
                className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Thêm nhân viên
              </button>
            )}
          </div>
        </div>

        {/* Leader Request New Employee Form */}
        {showRequestForm && isLeader && (
          <form onSubmit={handleSubmitUserRequest} className="p-4 bg-blue-50/50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-5 gap-3">
            <input
              required
              placeholder="Họ và tên NV mới"
              value={reqForm.fullName}
              onChange={(e) => setReqForm({ ...reqForm, fullName: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            />
            <input
              placeholder="Số điện thoại"
              value={reqForm.phone}
              onChange={(e) => setReqForm({ ...reqForm, phone: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            />
            <select
              value={reqForm.role}
              onChange={(e) => setReqForm({ ...reqForm, role: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            >
              <option value="FIELD_SALE">Sales</option>
              <option value="STAFF">Nhân viên</option>
            </select>
            <input
              placeholder="Ghi chú cho HR..."
              value={reqForm.note}
              onChange={(e) => setReqForm({ ...reqForm, note: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            />
            <button type="submit" className="px-4 py-2 rounded bg-blue-600 text-white text-xs font-semibold">
              Gửi yêu cầu HR
            </button>
          </form>
        )}

        {/* HR Create User Form */}
        {showCreate && isHrOrAdmin && (
          <form onSubmit={handleCreateUser} className="p-4 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              required
              placeholder="Mã NV (VD: 80500)"
              value={form.employeeCode}
              onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            />
            <input
              required
              placeholder="Tên đăng nhập"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            />
            <input
              required
              placeholder="Họ và tên"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            />
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            >
              {Object.entries(ROLE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              value={form.departmentId}
              onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            >
              <option value="">-- Chọn phòng ban / nhóm --</option>
              {depts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <input
              placeholder="Số điện thoại"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            />
            <input
              maxLength={4}
              placeholder="4 số cuối CCCD (đối chiếu quên MK)"
              value={form.cccdLast4}
              onChange={(e) => setForm({ ...form, cccdLast4: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              className="px-3 py-2 rounded border border-slate-300 text-xs bg-white"
            />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={form.allowExternalAccess}
                onChange={(e) => setForm({ ...form, allowExternalAccess: e.target.checked })}
              />
              Cho phép vào từ 4G/5G
            </label>
            <button type="submit" className="px-4 py-2 rounded bg-blue-600 text-white text-xs font-semibold">
              Lưu nhân viên
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Mã NV / Tài khoản</th>
                {isItOrAdmin && <th className="px-4 py-2.5">Mật khẩu (IT)</th>}
                <th className="px-4 py-2.5">Họ và tên</th>
                <th className="px-4 py-2.5">Nhóm / Phòng</th>
                <th className="px-4 py-2.5">Vai trò</th>
                <th className="px-4 py-2.5">Phép còn</th>
                <th className="px-4 py-2.5">Thiết bị ĐT</th>
                <th className="px-4 py-2.5">4G/5G Ngoài (Bấm để đổi)</th>
                <th className="px-4 py-2.5">Hồ sơ / CV</th>
                {(isHrOrAdmin || isItOrAdmin) && <th className="px-4 py-2.5 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {users
                .filter((u) => {
                  if (staffDeptFilter && u.departmentId !== staffDeptFilter && u.department?.id !== staffDeptFilter) {
                    return false;
                  }
                  if (staffSearch.trim()) {
                    const q = staffSearch.trim().toLowerCase();
                    return (
                      String(u.fullName || '').toLowerCase().includes(q) ||
                      String(u.employeeCode || '').toLowerCase().includes(q) ||
                      String(u.phone || '').toLowerCase().includes(q)
                    );
                  }
                  return true;
                })
                .map((u) => (
                <tr key={u.id} className={`hover:bg-slate-50 ${!u.isActive ? 'bg-red-50/40' : ''}`}>
                  <td className="px-4 py-2.5 font-mono text-slate-500">
                    <div className="font-semibold text-slate-700">{u.employeeCode}</div>
                    <div className="text-[11px] text-blue-600">{u.username}</div>
                  </td>
                  {isItOrAdmin && (
                    <td className="px-4 py-2.5 font-mono">
                      {u.lastPlainPassword ? (
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-bold text-[11px]">
                            {u.lastPlainPassword}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(`TK: ${u.username} | MK: ${u.lastPlainPassword}`);
                              setCopiedPwId(u.id);
                              setTimeout(() => setCopiedPwId(null), 1500);
                            }}
                            className="text-[10px] text-blue-600 hover:underline font-sans font-semibold"
                          >
                            {copiedPwId === u.id ? 'Đã copy' : 'Copy'}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-sans italic">Chưa ghi nhận</span>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-2.5 font-semibold text-slate-900">
                    <div>{u.fullName}</div>
                    {(u.phone || u.cccdLast4) && (
                      <div className="text-[10px] text-slate-400 font-normal font-mono">
                        {u.phone || '-'} {u.cccdLast4 ? `• CCCD *${u.cccdLast4}` : ''}
                      </div>
                    )}
                    {!u.isActive && (
                      <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-semibold">
                        Đã khóa {u.offboardedAt ? `(${new Date(u.offboardedAt).toLocaleDateString('vi-VN')})` : ''}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{u.department?.name || '-'}</td>
                  <td className="px-4 py-2.5">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-bold text-emerald-700">{u.remainingLeaveDays.toFixed(1)}</td>
                  <td className="px-4 py-2.5">
                    {u.mobileDeviceId ? (
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-mono text-[10px]" title={u.mobileDeviceId}>
                          Đã gắn ({u.mobileDeviceId.slice(0, 8)}...)
                        </span>
                        {['IT_HELPDESK', 'HR', 'SUPER_ADMIN'].includes(currentUser.role) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/hr/users/${u.id}/unbind-mobile`, { method: 'POST' });
                              setMsg(`Đã gỡ liên kết điện thoại của ${u.fullName}`);
                              load();
                            }}
                            className="px-1.5 py-0.5 rounded border border-slate-300 text-[10px] font-semibold text-slate-600 hover:bg-red-50 hover:text-red-600"
                          >
                            Gỡ
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400 text-[11px]">Chưa gắn</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => handleToggleExternal(u)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                        u.allowExternalAccess
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
                      } cursor-pointer`}
                      title={isHrOrAdmin ? 'Bấm để bật/tắt quyền vào từ 4G/5G bên ngoài' : 'Chỉ HR/Admin mới có quyền đổi'}
                    >
                      {u.allowExternalAccess ? (
                        <>
                          <Globe className="w-3 h-3" /> Cho phép 4G/5G
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="w-3 h-3" /> Chỉ LAN
                        </>
                      )}
                    </button>
                  </td>
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => openDocsModal(u)}
                      className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-blue-600" />
                      Hồ sơ ({u._count?.documents ?? 0})
                    </button>
                  </td>
                  {(isHrOrAdmin || isItOrAdmin) && (
                    <td className="px-4 py-2.5 text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(u)}
                        className="px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-[11px] font-semibold"
                      >
                        {isHrOrAdmin ? 'Sửa' : 'Tài khoản / MK'}
                      </button>
                      {isHrOrAdmin && u.id !== currentUser.id && (
                        u.isActive ? (
                          <button
                            onClick={() => handleOffboard(u.id, u.fullName)}
                            className="px-2 py-1 rounded bg-red-50 text-red-700 hover:bg-red-100 inline-flex items-center gap-1"
                            title="Offboarding 1 chạm"
                          >
                            <UserX className="w-3 h-3" /> Nghỉ việc
                          </button>
                        ) : (
                          <button
                            onClick={() => handleRehire(u.id, u.fullName)}
                            className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1 font-semibold"
                            title="Mở khóa & khôi phục tài khoản"
                          >
                            <RotateCcw className="w-3 h-3" /> Mở khóa
                          </button>
                        )
                      )}
                      {isItOrAdmin && u.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u.id, u.fullName, u.username)}
                          className="px-2 py-1 rounded border border-red-200 bg-white text-red-600 hover:bg-red-50 inline-flex items-center gap-1 font-semibold"
                          title="Xóa vĩnh viễn tài khoản (IT/Admin)"
                        >
                          <Trash2 className="w-3 h-3" /> Xóa
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Filter Bar for Active vs Locked Users */}
      {(isHrOrAdmin || isItOrAdmin) && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-5 py-3">
          <div className="text-xs font-bold text-slate-700">Chế độ xem danh sách nhân sự:</div>
          <div className="flex gap-1.5">
            {([
              ['ACTIVE', 'Đang hoạt động'],
              ['LOCKED', 'Đã khóa / Nghỉ việc'],
              ['ALL', 'Tất cả'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setUserFilter(val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  userFilter === val
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      </>
      )}

      {/* HR Audit Log Section */}
      {subTab === 'AUDIT' && ['HR', 'SUPER_ADMIN', 'IT_HELPDESK'].includes(currentUser.role) && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-bold text-slate-900">Nhật Ký Khóa / Mở Khóa & Lưu Trữ Hồ Sơ</h3>
          </div>
          <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-100 text-xs">
            {auditLogs.length === 0 ? (
              <div className="p-8 text-center text-slate-400">Chưa có nhật ký nào được ghi nhận.</div>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="px-5 py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-slate-900">{log.actor?.fullName || 'Hệ thống'}</span>{' '}
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-[10px] text-slate-700">
                      {log.action === 'OFFBOARD_USER'
                        ? 'KHÓA TÀI KHOẢN'
                        : log.action === 'REHIRE_USER'
                        ? 'MỞ KHÓA'
                        : log.action === 'UPLOAD_DOCUMENT'
                        ? 'TẢI LÊN HỒ SƠ'
                        : log.action === 'DELETE_DOCUMENT'
                        ? 'XÓA HỒ SƠ'
                        : log.action}
                    </span>{' '}
                    {log.targetUser && (
                      <span className="font-semibold text-blue-700">
                        {log.targetUser.fullName} ({log.targetUser.employeeCode})
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {new Date(log.createdAt).toLocaleString('vi-VN')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Unified Employee Slide-over Drawer (Info + Edit + CV/CCCD Archive) */}
      {(editUser || docUser) && (() => {
        const activeUser = editUser || docUser;
        return (
          <div
            onClick={() => {
              setEditUser(null);
              setDocUser(null);
            }}
            className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white max-w-lg w-full h-full shadow-2xl border-l border-slate-200 flex flex-col"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {activeUser.fullName} ({activeUser.employeeCode})
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {ROLE_LABELS[activeUser.role] || activeUser.role} · {activeUser.department?.name || 'Chưa phân nhóm'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditUser(null);
                    setDocUser(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 pt-3 border-b border-slate-200 flex gap-4 text-xs font-semibold">
                {(isHrOrAdmin || isItOrAdmin) && (
                  <button
                    type="button"
                    onClick={() => setDrawerTab('INFO')}
                    className={`pb-2.5 border-b-2 transition ${
                      drawerTab === 'INFO'
                        ? 'border-slate-900 text-slate-900'
                        : 'border-transparent text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Thông tin & Quyền
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerTab('DOCS')}
                  className={`pb-2.5 border-b-2 transition ${
                    drawerTab === 'DOCS'
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Kho Hồ Sơ / CV ({docs.length})
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5">
                {drawerErr && (
                  <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                    {drawerErr}
                  </div>
                )}
                {drawerTab === 'INFO' && (isHrOrAdmin || isItOrAdmin) ? (
                  <form onSubmit={handleSaveEditUser} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Họ và tên</label>
                      <input
                        required
                        disabled={!isHrOrAdmin}
                        value={editForm.fullName}
                        onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs disabled:bg-slate-50"
                      />
                    </div>
                    {currentUser.role === 'SUPER_ADMIN' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Tên đăng nhập (Dev Super Admin có thể đổi trực tiếp)
                        </label>
                        <input
                          required
                          value={editForm.username}
                          onChange={(e) =>
                            setEditForm({ ...editForm, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-blue-300 bg-blue-50/40 text-xs font-mono font-semibold text-blue-800"
                        />
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Số điện thoại</label>
                        <input
                          disabled={!isHrOrAdmin}
                          value={editForm.phone}
                          onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">4 số cuối CCCD</label>
                        <input
                          disabled={!isHrOrAdmin}
                          maxLength={4}
                          placeholder="VD: 1234"
                          value={editForm.cccdLast4}
                          onChange={(e) =>
                            setEditForm({ ...editForm, cccdLast4: e.target.value.replace(/\D/g, '').slice(0, 4) })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono disabled:bg-slate-50"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Vai trò</label>
                      <select
                        disabled={!isHrOrAdmin}
                        value={editForm.role}
                        onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-50"
                      >
                        {Object.entries(ROLE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Phòng ban / Nhóm</label>
                      <select
                        disabled={!isHrOrAdmin}
                        value={editForm.departmentId}
                        onChange={(e) => setEditForm({ ...editForm, departmentId: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-50"
                      >
                        <option value="">-- Chưa phân nhóm --</option>
                        {depts.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {isHrOrAdmin && (
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                      >
                        Lưu thay đổi
                      </button>
                    )}

                    <div className="pt-4 border-t border-slate-200 space-y-2.5">
                      <div className="text-xs font-bold text-slate-900">Tài khoản & Cấp lại mật khẩu</div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                        <div>Tên đăng nhập: <span className="font-mono font-bold text-blue-700">{activeUser.username}</span></div>
                        {isItOrAdmin && (
                          <div>
                            Mật khẩu hiện tại:{' '}
                            <span className="font-mono font-bold text-amber-800">
                              {activeUser.lastPlainPassword || 'Chưa ghi nhận (hãy bấm cấp lại)'}
                            </span>
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500">
                          {isItOrAdmin
                            ? 'Khi cấp lại mật khẩu tạm 1 lần, hệ thống sẽ hiện mật khẩu mới ngay bên dưới để IT copy gửi cho nhân viên (nhân viên đăng nhập xong sẽ bắt buộc đổi mật khẩu mới).'
                            : 'HR không xem được mật khẩu nhân viên. Nếu cần cấp lại mật khẩu tạm 1 lần, bấm nút bên dưới và copy gửi cho nhân viên.'}
                        </div>
                      </div>

                      {resetResult && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs space-y-2">
                          <div className="font-bold text-emerald-900">Đã cấp mật khẩu tạm 1 lần thành công!</div>
                          <div className="font-mono text-emerald-800">
                            TK: <b>{resetResult.username}</b> | MK tạm: <b className="text-sm">{resetResult.tempPassword}</b>
                          </div>
                          <div className="text-[11px] text-emerald-700">
                            Hệ thống KHÔNG tự gửi tin nhắn ra ngoài; vui lòng bấm Copy và gửi cho nhân viên qua Chat/Zalo.
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(
                                `Tài khoản: ${resetResult.username}\nMật khẩu tạm 1 lần: ${resetResult.tempPassword}\n(Đăng nhập xong vui lòng đổi mật khẩu mới ngay)`,
                              );
                              setMsg('Đã copy tài khoản & mật khẩu tạm vào clipboard!');
                            }}
                            className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                          >
                            Copy Tài khoản & MK tạm
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Cấp lại mật khẩu tạm 1 lần cho ${activeUser.fullName} (${activeUser.username})?`)) return;
                          const res = await apiFetch(`/api/hr/users/${activeUser.id}/reset-password`, {
                            method: 'POST',
                            body: JSON.stringify({}),
                          });
                          setResetResult({ username: res.username, tempPassword: res.tempPassword });
                          setEditUser((prev: any) => (prev ? { ...prev, lastPlainPassword: res.tempPassword } : prev));
                          setDocUser((prev: any) => (prev ? { ...prev, lastPlainPassword: res.tempPassword } : prev));
                          setMsg(`Tài khoản: ${res.username} | MK tạm mới: ${res.tempPassword} (Bắt buộc đổi MK khi đăng nhập)`);
                          load();
                        }}
                        className="w-full py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold"
                      >
                        Cấp lại mật khẩu tạm 1 lần
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-4">
                    {isHrOrAdmin && (
                      <form onSubmit={handleUploadDoc} className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Loại hồ sơ</label>
                            <select
                              value={docType}
                              onChange={(e) => setDocType(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
                            >
                              <option value="CV">CV / Sơ yếu lý lịch</option>
                              <option value="CCCD">CCCD / CMND</option>
                              <option value="CONTRACT">Hợp đồng lao động</option>
                              <option value="DEGREE">Bằng cấp / Chứng chỉ</option>
                              <option value="OTHER">Hồ sơ khác</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tên tài liệu</label>
                            <input
                              type="text"
                              value={docTitle}
                              onChange={(e) => setDocTitle(e.target.value)}
                              placeholder="VD: CCCD mặt trước..."
                              className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <input
                            type="file"
                            required
                            onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                            className="text-[11px] text-slate-600 flex-1 min-w-0"
                          />
                          <button
                            type="submit"
                            disabled={uploadingDoc || !docFile}
                            className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            {uploadingDoc ? 'Đang tải...' : 'Tải lên'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                      {docs.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-400">
                          Chưa có hồ sơ nào được lưu cho nhân viên này.
                        </div>
                      ) : (
                        docs.map((d) => (
                          <div key={d.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                                  {d.docType}
                                </span>
                                <span className="font-semibold text-slate-900 truncate">{d.title}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                                {d.fileName} · {(d.fileSize / 1024).toFixed(0)} KB
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={`${getApiBase()}${d.fileUrl}`}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                              >
                                Mở
                              </a>
                              {isHrOrAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDoc(d.id)}
                                  className="p-1.5 rounded text-red-600 hover:bg-red-50"
                                  title="Xóa tài liệu"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

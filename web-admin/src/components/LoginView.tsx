'use client';

import React, { useState } from 'react';
import { ShieldCheck, KeyRound, Monitor, Smartphone, AlertCircle, CheckCircle2 } from 'lucide-react';
import { apiFetch, getMobileDeviceId } from '@/lib/api';

interface LoginViewProps {
  onSuccess: (user: any, token: string) => void;
}

export default function LoginView({ onSuccess }: LoginViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Forgot password modal state
  const [showForgot, setShowForgot] = useState(false);
  const [fpUser, setFpUser] = useState('');
  const [fpVerify, setFpVerify] = useState('');
  const [fpMsg, setFpMsg] = useState('');
  const [fpErr, setFpErr] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          mobileDeviceId: isMobile ? getMobileDeviceId() : undefined,
        }),
      });
      localStorage.setItem('lan_hr_token', data.token);
      onSuccess(data.user, data.token);
    } catch (err: any) {
      setError(err.message || 'Đăng nhập thất bại');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpErr('');
    setFpMsg('');
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({
          username: fpUser,
          verificationInfo: fpVerify,
          hostname: typeof window !== 'undefined' ? window.location.hostname : 'WEB',
        }),
      });
      setFpMsg(res.message);
    } catch (err: any) {
      setFpErr(err.message || 'Không thể gửi yêu cầu');
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-950">
      {/* Left Tactical Brand Panel */}
      <div className="lg:w-5/12 bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-800 p-8 lg:p-12 flex flex-col justify-between text-slate-100">
        <div>
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-md bg-blue-600/15 border border-blue-500/30 text-blue-400 text-xs font-semibold tracking-wide uppercase">
            <ShieldCheck className="w-4 h-4" />
            LAN-First Enterprise Suite
          </div>
          <h1 className="mt-6 text-2xl lg:text-3xl font-bold tracking-tight text-white">
            Hệ Thống Quản Trị Nhân Sự & Mạng Nội Bộ
          </h1>
          <p className="mt-3 text-sm text-slate-400 leading-relaxed">
            Một cổng đăng nhập thống nhất cho toàn doanh nghiệp. Giao diện và quyền hạn tự động điều chỉnh theo vai trò: Dev Admin, IT Helpdesk, HR, Leader, Nhân viên & Sale.
          </p>
        </div>

        <div className="mt-8 space-y-3 text-xs text-slate-400">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-800/50 border border-slate-800">
            <Monitor className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Văn phòng: Chấm công bắt buộc qua Desktop PC LAN + Quét QR động 30s.</span>
          </div>
          <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-800/50 border border-slate-800">
            <Smartphone className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Sale thị trường: Check-in GPS + Ảnh Watermark thời gian thực qua 4G/5G.</span>
          </div>
        </div>
      </div>

      {/* Right Login Form */}
      <div className="flex-1 bg-slate-50 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-sm p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Đăng nhập hệ thống</h2>
            <p className="text-sm text-slate-500 mt-1">Sử dụng tài khoản nội bộ được cấp bởi HR / IT</p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Tên đăng nhập / Mã NV
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="VD: admin, hr, trantrunghau, hanhduyen..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Mật khẩu
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition disabled:opacity-50"
            >
              {loading ? 'Đang xác thực...' : 'Đăng nhập'}
            </button>
          </form>

          <div className="mt-4 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => setShowForgot(true)}
              className="text-blue-600 hover:text-blue-700 font-medium inline-flex items-center gap-1"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Quên mật khẩu? Xin cấp lại cho IT
            </button>
            <span className="text-slate-400 font-mono">MK mặc định: 123456</span>
          </div>

          {/* Quick Test Accounts */}
          <div className="mt-6 pt-5 border-t border-slate-100">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
              Tài khoản mẫu (Test nhanh phân quyền):
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: 'Dev Admin', u: 'admin' },
                { label: 'IT Helpdesk', u: 'helpdesk' },
                { label: 'HR Nhân sự', u: 'hr' },
                { label: 'Leader Hậu', u: 'trantrunghau' },
                { label: 'Sale Duyên', u: 'hanhduyen' },
                { label: 'NV Dũng', u: 'anhdung' },
              ].map((acc) => (
                <button
                  key={acc.u}
                  type="button"
                  onClick={() => {
                    setUsername(acc.u);
                    setPassword('123456');
                  }}
                  className="px-2 py-1.5 text-xs rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium truncate"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgot && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 border border-slate-200 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Xin cấp lại mật khẩu (IT Helpdesk)</h3>
            <p className="text-xs text-slate-500 mt-1">
              Yêu cầu sẽ được gửi trực tiếp kèm IP máy của bạn tới bảng điều khiển IT/Helpdesk.
            </p>
            <form onSubmit={handleForgotSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên đăng nhập hoặc Mã nhân viên
                </label>
                <input
                  type="text"
                  required
                  value={fpUser}
                  onChange={(e) => setFpUser(e.target.value)}
                  placeholder="VD: 80032 hoặc hanhduyen"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  4 số cuối SĐT hoặc 4 số cuối CCCD
                </label>
                <input
                  type="text"
                  required
                  value={fpVerify}
                  onChange={(e) => setFpVerify(e.target.value)}
                  placeholder="VD: 0032"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              {fpErr && <p className="text-xs text-red-600">{fpErr}</p>}
              {fpMsg && (
                <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{fpMsg}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForgot(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  Gửi yêu cầu IT
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Camera, MapPin, QrCode, CheckCircle2, ExternalLink } from 'lucide-react';
import { apiFetch, getApiBase, getMobileDeviceId, getSocketConfig } from '@/lib/api';

export default function SaleCheckinView({ currentUser }: { currentUser: any }) {
  const [visits, setVisits] = useState<any[]>([]);
  const [clientName, setClientName] = useState('');
  const [note, setNote] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [addressText, setAddressText] = useState('');
  const [watermarkedBlob, setWatermarkedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Office QR verify input (Camera Scanner + manual fallback)
  const [qrToken, setQrToken] = useState('');
  const [scanningQr, setScanningQr] = useState(false);
  const [pendingQrConfirm, setPendingQrConfirm] = useState<{
    sessionToken: string;
    hostname: string;
    ipAddress: string;
  } | null>(null);
  const qrScannerRef = useRef<any>(null);
  const qrFileInputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadVisits = async () => {
    try {
      const data = await apiFetch('/api/attendance/sale-visits');
      setVisits(data);
    } catch (e: any) {
      setErr(e.message || 'Không thể tải danh sách điểm hẹn');
    }
  };

  useEffect(() => {
    loadVisits();
    const fetchAddr = (lat: number, lng: number) => {
      apiFetch(`/api/attendance/reverse-geocode?lat=${lat}&lon=${lng}`)
        .then((r) => {
          if (r?.address) setAddressText(r.address);
        })
        .catch(() => {});
    };
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          fetchAddr(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          setCoords({ lat: 10.7769, lng: 106.7009 });
          fetchAddr(10.7769, 106.7009);
        },
      );
    }
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socket.on('attendance_updated', () => loadVisits());
    socket.on('hr_request_updated', () => loadVisits());
    return () => {
      socket.disconnect();
    };
  }, []);

  const handleCapturePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxW = 1024;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      // Draw Timemark-style Watermark Overlay
      const now = new Date();
      const timeStr = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      const dateStr = now.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
      const gpsStr = coords
        ? `${coords.lat.toFixed(5)}°N, ${coords.lng.toFixed(5)}°E`
        : 'Đang lấy tọa độ GPS';
      const addrLine = addressText || `Tọa độ: ${gpsStr}`;

      const base = Math.min(canvas.width, canvas.height);
      const timeFont = Math.max(42, Math.round(base * 0.085));
      const dateFont = Math.max(18, Math.round(base * 0.032));
      const bodyFont = Math.max(16, Math.round(base * 0.028));
      const pad = Math.max(20, Math.round(base * 0.035));

      // Gradient backdrop at bottom for high contrast
      const overlayH = Math.round(timeFont + bodyFont * 5.2 + pad * 2);
      const grad = ctx.createLinearGradient(0, canvas.height - overlayH, 0, canvas.height);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
      grad.addColorStop(0.28, 'rgba(15, 23, 42, 0.72)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, canvas.height - overlayH, canvas.width, overlayH);

      let y = canvas.height - overlayH + pad + timeFont;
      // Big Time + Amber Divider + Date
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${timeFont}px sans-serif`;
      ctx.fillText(timeStr, pad, y);
      const timeW = ctx.measureText(timeStr).width;

      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(pad + timeW + 14, y - timeFont * 0.8, 4, timeFont * 0.85);

      ctx.fillStyle = '#f8fafc';
      ctx.font = `bold ${dateFont}px sans-serif`;
      ctx.fillText(dateStr, pad + timeW + 28, y - timeFont * 0.25);

      y += bodyFont * 1.4;
      // Street address (truncate/wrap cleanly into max 2 lines)
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${bodyFont}px sans-serif`;
      const maxWText = canvas.width - pad * 2;
      const words = addrLine.split(' ');
      let line1 = '';
      let line2 = '';
      for (const w of words) {
        if (ctx.measureText(line1 + w).width < maxWText && !line2) {
          line1 += (line1 ? ' ' : '') + w;
        } else {
          line2 += (line2 ? ' ' : '') + w;
        }
      }
      ctx.fillText(line1, pad, y);
      if (line2) {
        y += bodyFont * 1.3;
        ctx.fillText(line2.slice(0, 65), pad, y);
      }

      // Frosted info card
      y += bodyFont * 0.8;
      const cardH = bodyFont * 3.1;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(pad, y, maxWText, cardH);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = `${Math.round(bodyFont * 0.88)}px sans-serif`;
      ctx.fillText(`NV: ${currentUser.fullName} (${currentUser.employeeCode})`, pad + 12, y + bodyFont * 1.1);
      ctx.fillText(`GPS: ${gpsStr}${clientName ? `  |  KH: ${clientName}` : ''}`, pad + 12, y + bodyFont * 2.35);

      canvas.toBlob(
        (blob) => {
          if (blob) {
            setWatermarkedBlob(blob);
            setPreviewUrl(URL.createObjectURL(blob));
          }
        },
        'image/jpeg',
        0.85,
      );
    };
    img.src = URL.createObjectURL(file);
  };

  const submitSaleVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!watermarkedBlob) {
      setErr('Vui lòng chụp ảnh thực tế tại điểm hẹn khách hàng');
      return;
    }
    try {
      const fd = new FormData();
      fd.append('photo', watermarkedBlob, 'visit.jpg');
      fd.append('clientName', clientName);
      fd.append('note', note);
      fd.append('latitude', String(coords?.lat || 10.7769));
      fd.append('longitude', String(coords?.lng || 106.7009));
      fd.append('addressText', addressText);

      await apiFetch('/api/attendance/sale-visit', { method: 'POST', body: fd });
      setClientName('');
      setNote('');
      setWatermarkedBlob(null);
      setPreviewUrl('');
      setMsg('Đã Check-in gặp khách hàng kèm ảnh Watermark GPS!');
      loadVisits();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const verifyTokenString = async (tokenValue: string) => {
    setErr('');
    setMsg('');
    const clean = tokenValue.trim();
    try {
      if (clean.startsWith('QRLOGIN:') || /^\d{6}$/.test(clean)) {
        const info = await apiFetch(`/api/auth/qr-login/inspect?token=${encodeURIComponent(clean)}`);
        setPendingQrConfirm(info);
        return;
      }
      await apiFetch('/api/attendance/qr-verify', {
        method: 'POST',
        body: JSON.stringify({
          token: clean,
          mobileDeviceId: getMobileDeviceId(),
        }),
      });
      setQrToken('');
      setMsg('Xác nhận Check-in PC Văn Phòng thành công!');
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const confirmZaloQrLogin = async () => {
    if (!pendingQrConfirm) return;
    setErr('');
    setMsg('');
    try {
      const res = await apiFetch('/api/auth/qr-login/confirm', {
        method: 'POST',
        body: JSON.stringify({
          sessionToken: pendingQrConfirm.sessionToken,
          mobileDeviceId: getMobileDeviceId(),
        }),
      });
      setPendingQrConfirm(null);
      setQrToken('');
      setMsg(res.message);
    } catch (e: any) {
      setPendingQrConfirm(null);
      setErr(e.message);
    }
  };

  const verifyOfficeQr = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyTokenString(qrToken);
  };

  const startQrCamera = async () => {
    setErr('');
    if (!navigator.mediaDevices?.getUserMedia) {
      // On HTTP LAN, iOS/Android browsers block live getUserMedia -> fallback to native Camera photo QR scan!
      qrFileInputRef.current?.click();
      return;
    }
    setScanningQr(true);
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      setTimeout(async () => {
        try {
          const scanner = new Html5Qrcode('qr-reader');
          qrScannerRef.current = scanner;
          await scanner.start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 220, height: 220 } },
            async (decodedText: string) => {
              await stopQrCamera();
              await verifyTokenString(decodedText);
            },
            () => {},
          );
        } catch (innerErr: any) {
          setScanningQr(false);
          setErr('Trình duyệt HTTP không hỗ trợ Camera Live — vui lòng dùng nút "Chụp Ảnh QR (HTTP LAN)".');
        }
      }, 100);
    } catch (e: any) {
      setScanningQr(false);
      setErr('Không mở được Camera: ' + (e?.message || ''));
    }
  };

  const stopQrCamera = async () => {
    try {
      if (qrScannerRef.current) {
        await qrScannerRef.current.stop();
        qrScannerRef.current.clear();
        qrScannerRef.current = null;
      }
    } catch {}
    setScanningQr(false);
  };

  const handleScanQrPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr('');
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const scanner = new Html5Qrcode('qr-file-temp');
      const decodedText = await scanner.scanFile(file, true);
      scanner.clear();
      await verifyTokenString(decodedText);
    } catch {
      setErr('Không nhận diện được mã QR trong ảnh. Vui lòng chụp rõ nét vào mã QR trên màn hình PC.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {currentUser.role === 'FIELD_SALE' && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
            currentUser.allowExternalAccess
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          <span>
            {currentUser.allowExternalAccess
              ? 'Đã được Leader duyệt đi gặp khách: Bạn có thể Check-in và chụp ảnh từ mạng bên ngoài (tự động trở về chế độ nội bộ sau khi hoàn tất).'
              : 'Chế độ nội bộ: Chỉ chấm công trong mạng công ty. Nếu đi gặp khách hàng, vui lòng gửi đơn "Xin đi gặp khách hàng" để Leader duyệt.'}
          </span>
        </div>
      )}
      {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{err}</div>}
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Field Sale GPS + Camera Watermark */}
        <form onSubmit={submitSaleVisit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">Check-in Gặp Khách Hàng (GPS + Watermark)</h3>
            </div>
            {coords && (
              <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tên khách hàng / Công ty</label>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="VD: Anh Minh - Công ty ABC"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Ghi chú cuộc hẹn</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nội dung trao đổi, báo giá..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleCapturePhoto}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full py-3 rounded-lg border-2 border-dashed border-slate-300 hover:border-blue-500 text-slate-600 text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Camera className="w-4 h-4" />
              Chụp ảnh trực tiếp tại điểm hẹn (Tự đóng dấu Ngày/Giờ/GPS)
            </button>
            {previewUrl && (
              <img src={previewUrl} alt="Watermark preview" className="mt-3 rounded-lg max-h-72 w-full object-contain bg-slate-900 border border-slate-200" />
            )}
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            Xác nhận Check-in Khách Hàng
          </button>
        </form>

        {/* Office QR Check-in Verification */}
        <form onSubmit={verifyOfficeQr} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs h-fit">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-slate-800" />
            <h3 className="text-sm font-bold text-slate-900">Xác Nhận QR Check-in PC Văn Phòng</h3>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Dùng điện thoại đang kết nối Wifi LAN công ty để quét mã QR hiển thị trên màn hình máy tính PC/Laptop của bạn.
          </p>

          <div id="qr-file-temp" className="hidden" />
          <input
            ref={qrFileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleScanQrPhoto}
            className="hidden"
          />

          {!scanningQr ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={startQrCamera}
                className="py-2.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <QrCode className="w-4 h-4" />
                Camera Quét QR (HTTPS)
              </button>
              <button
                type="button"
                onClick={() => qrFileInputRef.current?.click()}
                className="py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Camera className="w-4 h-4" />
                Chụp Ảnh QR (HTTP LAN)
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div id="qr-reader" className="w-full rounded-lg overflow-hidden border border-slate-300" />
              <button
                type="button"
                onClick={stopQrCamera}
                className="w-full py-2 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                Tắt Camera
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <input
              type="text"
              required
              value={qrToken}
              onChange={(e) => setQrToken(e.target.value)}
              placeholder="Nhập mã 6 số trên màn hình PC (VD: 482915)..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              Xác nhận đăng nhập PC
            </button>
          </div>
        </form>
      </div>

      {/* Sale Route Map & Visit History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Nhật Ký & Tuyến Đường Check-in Sale</h3>
          <span className="text-xs text-slate-500">{visits.length} lượt gặp khách</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
          {visits.map((v) => (
            <div key={v.id} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50">
              {v.photoPath && (
                <img
                  src={`${getApiBase()}${v.photoPath}`}
                  alt={v.clientName}
                  className="w-full h-44 object-cover border-b border-slate-200"
                />
              )}
              <div className="p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{v.clientName}</span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {new Date(v.checkedInAt).toLocaleString('vi-VN')}
                  </span>
                </div>
                <p className="text-xs text-slate-600">Sale: <b>{v.user?.fullName}</b></p>
                {v.addressText && <p className="text-[11px] text-slate-500">{v.addressText}</p>}
                {v.note && <p className="text-xs text-slate-500">{v.note}</p>}
                <a
                  href={`https://www.google.com/maps?q=${v.latitude},${v.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline pt-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  Xem vị trí GPS trên bản đồ
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2-Step QR Login Confirmation Modal (Anti-QRLJacking) */}
      {pendingQrConfirm && (
        <div className="fixed inset-0 bg-slate-950/70 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 border border-slate-200 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Xác nhận Đăng nhập PC?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Bạn có chắc muốn đăng nhập tài khoản <b>{currentUser.fullName}</b> & Check-in làm việc trên máy tính:
            </p>
            <div className="p-3 rounded-lg bg-slate-100 text-xs font-mono space-y-1">
              <div>Tên máy: <b>{pendingQrConfirm.hostname}</b></div>
              <div>IP LAN: <b>{pendingQrConfirm.ipAddress}</b></div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingQrConfirm(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
              >
                Từ chối
              </button>
              <button
                type="button"
                onClick={confirmZaloQrLogin}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Đồng ý đăng nhập PC
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

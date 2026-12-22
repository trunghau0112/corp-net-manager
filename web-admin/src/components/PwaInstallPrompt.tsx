'use client';

import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

export default function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    if (isStandalone) return;
    if (localStorage.getItem('lan_hr_pwa_dismissed') === '1') return;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isMobile = isIos || /android/.test(ua);
    if (!isMobile) return;

    const onBeforeInstall = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setDismissed(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    if (isIos) {
      setShowIosGuide(true);
      setDismissed(false);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  if (dismissed || (!deferredPrompt && !showIosGuide)) return null;

  const handleClose = () => {
    localStorage.setItem('lan_hr_pwa_dismissed', '1');
    setDismissed(true);
  };

  const handleInstallAndroid = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDismissed(true);
    }
    setDeferredPrompt(null);
  };

  return (
    <div className="fixed bottom-16 md:bottom-4 left-3 right-3 z-50 md:hidden">
      <div className="bg-slate-900 text-white border border-slate-700 rounded-2xl p-3.5 shadow-2xl flex items-center gap-3">
        <img
          src="/icon-192.png"
          alt="CorpNet Workspace"
          className="w-10 h-10 rounded-xl shrink-0 border border-slate-700"
        />
        <div className="flex-1 min-w-0">
          <div className="text-xs font-bold text-white">Cài App CorpNet Workspace ra Màn hình chính</div>
          {deferredPrompt ? (
            <div className="text-[11px] text-slate-300 mt-0.5">
              Mở nhanh 1 chạm như app gốc, không cần gõ lại link web.
            </div>
          ) : (
            <div className="text-[11px] text-slate-300 mt-0.5 leading-snug">
              Bấm nút <Share className="w-3 h-3 inline text-blue-400 mx-0.5" /> <b>Chia sẻ</b> bên dưới → chọn <b>Thêm vào MH chính</b>.
            </div>
          )}
        </div>
        {deferredPrompt && (
          <button
            type="button"
            onClick={handleInstallAndroid}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Cài ngay
          </button>
        )}
        <button
          type="button"
          onClick={handleClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
          aria-label="Đóng"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { Monitor, X, MousePointer2 } from 'lucide-react';
import { getSocketConfig } from '@/lib/api';

interface RemoteViewerModalProps {
  targetUserId: string;
  targetName: string;
  itName: string;
  ticketTitle?: string;
  onClose: () => void;
}

export default function RemoteViewerModal({
  targetUserId,
  targetName,
  itName,
  ticketTitle,
  onClose,
}: RemoteViewerModalProps) {
  const [status, setStatus] = useState('Đang gửi yêu cầu xin phép nhân viên...');
  const [controlEnabled, setControlEnabled] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const sessionIdRef = useRef(`rem_${Date.now()}`);

  useEffect(() => {
    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socketRef.current = socket;
    const sessionId = sessionIdRef.current;

    socket.on('connect', () => {
      socket.emit('remote_request', {
        targetUserId,
        sessionId,
        itName,
        ticketTitle,
      });
    });

    socket.on('remote_consent', ({ accepted }) => {
      if (!accepted) {
        setStatus('Nhân viên đã TỪ CHỐI yêu cầu điều khiển từ xa.');
      } else {
        setStatus('Đã được đồng ý! Đang thiết lập luồng hình ảnh LAN...');
      }
    });

    socket.on('remote_signal', async ({ signal }) => {
      if (signal.type === 'offer') {
        const pc = new RTCPeerConnection({ iceServers: [] });
        pcRef.current = pc;

        pc.ontrack = (e) => {
          if (videoRef.current && e.streams[0]) {
            videoRef.current.srcObject = e.streams[0];
            setStatus('Đang kết nối trực tiếp (LAN WebRTC)');
          }
        };

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            socket.emit('remote_signal', {
              toUserId: targetUserId,
              toAgent: true,
              sessionId,
              signal: { type: 'ice', candidate: e.candidate },
            });
          }
        };

        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('remote_signal', {
          toUserId: targetUserId,
          toAgent: true,
          sessionId,
          signal: { type: 'answer', sdp: answer },
        });
      } else if (signal.type === 'ice' && signal.candidate && pcRef.current) {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(signal.candidate));
      }
    });

    socket.on('remote_stop', () => {
      setStatus('Phiên điều khiển đã kết thúc bởi nhân viên.');
      pcRef.current?.close();
    });

    return () => {
      socket.emit('remote_stop', { toUserId: targetUserId, toAgent: true, sessionId });
      pcRef.current?.close();
      socket.disconnect();
    };
  }, [targetUserId, itName, ticketTitle]);

  const sendMouse = (type: 'click' | 'dblclick' | 'rightclick', e: React.MouseEvent<HTMLVideoElement>) => {
    if (!controlEnabled || !videoRef.current || !socketRef.current) return;
    const rect = videoRef.current.getBoundingClientRect();
    const xRatio = (e.clientX - rect.left) / rect.width;
    const yRatio = (e.clientY - rect.top) / rect.height;
    socketRef.current.emit('remote_input', {
      targetUserId,
      sessionId: sessionIdRef.current,
      input: { type, xRatio, yRatio },
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!controlEnabled || !socketRef.current) return;
    if (e.key.length === 1) {
      socketRef.current.emit('remote_input', {
        targetUserId,
        sessionId: sessionIdRef.current,
        input: { type: 'key', key: e.key },
      });
    } else if (e.key === 'Enter') {
      socketRef.current.emit('remote_input', {
        targetUserId,
        sessionId: sessionIdRef.current,
        input: { type: 'key', key: '{ENTER}' },
      });
    } else if (e.key === 'Backspace') {
      socketRef.current.emit('remote_input', {
        targetUserId,
        sessionId: sessionIdRef.current,
        input: { type: 'key', key: '{BACKSPACE}' },
      });
    }
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 bg-slate-950/85 z-50 flex flex-col p-4 outline-none"
    >
      <div className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-t-xl px-4 py-3 text-white">
        <div className="flex items-center gap-3">
          <Monitor className="w-5 h-5 text-blue-400" />
          <div>
            <div className="text-sm font-bold">Hỗ Trợ Từ Xa: {targetName}</div>
            <div className="text-xs text-slate-400">{status}</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setControlEnabled(!controlEnabled)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              controlEnabled ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <MousePointer2 className="w-3.5 h-3.5" />
            {controlEnabled ? 'Đang bật Điều khiển Chuột/Phím' : 'Chỉ xem màn hình'}
          </button>
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" /> Đóng
          </button>
        </div>
      </div>

      <div className="flex-1 bg-black border-x border-b border-slate-800 rounded-b-xl flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          onClick={(e) => sendMouse('click', e)}
          onDoubleClick={(e) => sendMouse('dblclick', e)}
          onContextMenu={(e) => {
            e.preventDefault();
            sendMouse('rightclick', e);
          }}
          className="max-w-full max-h-full cursor-crosshair"
        />
      </div>
    </div>
  );
}

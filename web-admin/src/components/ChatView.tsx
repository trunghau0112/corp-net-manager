'use client';

import React, { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Send,
  Paperclip,
  Smile,
  Users,
  Plus,
  Reply,
  RotateCcw,
  Search,
  CheckCheck,
  FileText,
} from 'lucide-react';
import { apiFetch, getApiBase, getSocketConfig } from '@/lib/api';

const STICKERS = [
  { id: 'stk_ok', label: 'OK Sếp!', emoji: '🫡', bg: 'bg-blue-100 text-blue-800' },
  { id: 'stk_done', label: 'Đã xong!', emoji: '✅', bg: 'bg-emerald-100 text-emerald-800' },
  { id: 'stk_coffee', label: 'Làm ly cà phê', emoji: '☕', bg: 'bg-amber-100 text-amber-800' },
  { id: 'stk_fire', label: 'Chốt đơn!', emoji: '🔥', bg: 'bg-rose-100 text-rose-800' },
  { id: 'stk_clap', label: 'Quá đỉnh!', emoji: '👏', bg: 'bg-indigo-100 text-indigo-800' },
  { id: 'stk_wait', label: 'Đợi em xíu', emoji: '⏳', bg: 'bg-slate-200 text-slate-800' },
];

const REACTIONS = ['👍', '❤️', '😂', '🔥', '👏'];

const STATUS_OPTIONS = [
  { value: 'ONLINE', label: 'Đang làm việc', dot: 'bg-emerald-500' },
  { value: 'IN_MEETING', label: 'Đang họp', dot: 'bg-amber-500' },
  { value: 'CLIENT_VISIT', label: 'Đi gặp khách', dot: 'bg-blue-500' },
  { value: 'LUNCH_BREAK', label: 'Nghỉ trưa', dot: 'bg-slate-400' },
  { value: 'DO_NOT_DISTURB', label: 'Tập trung (DND)', dot: 'bg-rose-500' },
];

export default function ChatView({ currentUser }: { currentUser: any }) {
  const [rooms, setRooms] = useState<any[]>([]);
  const [activeRoom, setActiveRoom] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState<any>(null);
  const [showStickers, setShowStickers] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [workStatus, setWorkStatus] = useState(currentUser.workStatus || 'ONLINE');
  const [searchQ, setSearchQ] = useState('');
  const [chatErr, setChatErr] = useState('');
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Record<string, { fullName: string; at: number }>>({});
  const socketRef = useRef<Socket | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const searchQRef = useRef<string>('');
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadRooms = async () => {
    try {
      const data = await apiFetch('/api/chat/rooms');
      setRooms(data);
      if (!activeRoomIdRef.current && data.length > 0) {
        setActiveRoom(data[0]);
      }
    } catch (e: any) {
      setChatErr(e.message || 'Không thể tải danh sách phòng chat');
    }
  };

  const loadMessages = async (roomId: string, q?: string) => {
    try {
      const data = await apiFetch(`/api/chat/rooms/${roomId}/messages${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      if (activeRoomIdRef.current === roomId) {
        setMessages(data);
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      }
    } catch (e: any) {
      setChatErr(e.message || 'Không thể tải tin nhắn');
    }
  };

  useEffect(() => {
    loadRooms();
    apiFetch('/api/hr/directory').then(setAllUsers).catch(() => {});

    const token = localStorage.getItem('lan_hr_token');
    const { url, transports } = getSocketConfig();
    const socket = io(url, { auth: { token }, transports });
    socketRef.current = socket;

    socket.on('connect', () => {
      if (activeRoomIdRef.current) {
        socket.emit('join_room', { roomId: activeRoomIdRef.current });
      }
      setTimeout(() => {
        apiFetch('/api/hr/directory').then(setAllUsers).catch(() => {});
      }, 300);
    });

    socket.on('new_message', (msg: any) => {
      setRooms((prev) =>
        prev.map((r) => (r.id === msg.roomId ? { ...r, messages: [msg] } : r)),
      );
      if (msg.roomId === activeRoomIdRef.current) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      }
    });

    socket.on('message_updated', (updated: any) => {
      if (updated.roomId === activeRoomIdRef.current) {
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      }
    });

    socket.on('user_status_changed', ({ userId, workStatus: ws }: { userId: string; workStatus: string }) => {
      setAllUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, workStatus: ws } : u)));
    });

    socket.on('user_typing', ({ roomId, userId, fullName }: { roomId: string; userId?: string; fullName: string }) => {
      if (roomId !== activeRoomIdRef.current || userId === currentUser.id) return;
      const key = userId || fullName;
      setTypingUsers((prev) => ({ ...prev, [key]: { fullName, at: Date.now() } }));
    });

    const typingCleanup = setInterval(() => {
      const now = Date.now();
      setTypingUsers((prev) => {
        const entries = Object.entries(prev).filter(([, v]) => now - v.at < 3000);
        if (entries.length === Object.keys(prev).length) return prev;
        return Object.fromEntries(entries);
      });
    }, 1000);

    const syncTimer = setInterval(() => {
      if (document.hidden) return;
      const rid = activeRoomIdRef.current || '';
      apiFetch(`/api/chat/sync${rid ? `?roomId=${encodeURIComponent(rid)}` : ''}`)
        .then((data: any) => {
          if (Array.isArray(data?.rooms)) setRooms(data.rooms);
          if (rid && Array.isArray(data?.messages) && !searchQRef.current) {
            setMessages((prev) => {
              const sameLen = prev.length === data.messages.length;
              const sameLast = prev[prev.length - 1]?.id === data.messages[data.messages.length - 1]?.id;
              if (sameLen && sameLast) return prev;
              setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
              return data.messages;
            });
          }
          if (Array.isArray(data?.typingUsers)) {
            const nowTs = Date.now();
            setTypingUsers((prev) => {
              const next: Record<string, { fullName: string; at: number }> = { ...prev };
              for (const t of data.typingUsers) {
                next[t.userId] = { fullName: t.fullName, at: nowTs };
              }
              return next;
            });
          }
          if (Array.isArray(data?.onlineUserIds)) {
            const onlineSet = new Set<string>(data.onlineUserIds);
            setAllUsers((prev) =>
              prev.map((u) =>
                onlineSet.has(u.id) && u.workStatus === 'OFFLINE' ? { ...u, workStatus: 'ONLINE' } : u,
              ),
            );
          }
        })
        .catch(() => {});
    }, 1200);

    const dirTimer = setInterval(() => {
      apiFetch('/api/hr/directory').then(setAllUsers).catch(() => {});
    }, 15000);

    return () => {
      clearInterval(typingCleanup);
      clearInterval(syncTimer);
      clearInterval(dirTimer);
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    activeRoomIdRef.current = activeRoom?.id || null;
    setSearchQ('');
    searchQRef.current = '';
    setTypingUsers({});
    if (activeRoom) {
      socketRef.current?.emit('join_room', { roomId: activeRoom.id });
      loadMessages(activeRoom.id, '');
    }
  }, [activeRoom?.id]);

  const appendSentMessage = (msg: any) => {
    if (!msg?.id) return;
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    setRooms((prev) => prev.map((r) => (r.id === msg.roomId ? { ...r, messages: [msg] } : r)));
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const sendText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || !activeRoom) return;
    setChatErr('');
    try {
      const msg = await apiFetch(`/api/chat/rooms/${activeRoom.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: input.trim(),
          messageType: 'TEXT',
          replyToId: replyTo?.id,
        }),
      });
      appendSentMessage(msg);
      setInput('');
      setReplyTo(null);
    } catch (e: any) {
      setChatErr(e.message || 'Gửi tin nhắn thất bại');
    }
  };

  const sendSticker = async (stk: (typeof STICKERS)[number]) => {
    if (!activeRoom) return;
    setShowStickers(false);
    setChatErr('');
    try {
      const msg = await apiFetch(`/api/chat/rooms/${activeRoom.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: JSON.stringify(stk),
          messageType: 'STICKER',
        }),
      });
      appendSentMessage(msg);
    } catch (e: any) {
      setChatErr(e.message || 'Không thể gửi sticker');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeRoom) return;
    setChatErr('');
    try {
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Tệp vượt quá giới hạn 20MB');
      }
      const fd = new FormData();
      fd.append('file', file);
      const uploaded = await apiFetch('/api/chat/upload', { method: 'POST', body: fd });
      const isImage = file.type.startsWith('image/');
      const msg = await apiFetch(`/api/chat/rooms/${activeRoom.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: isImage ? '[Hình ảnh]' : `[Tệp] ${uploaded.originalName}`,
          messageType: isImage ? 'IMAGE' : 'FILE',
          attachmentUrl: uploaded.url,
          attachmentName: uploaded.originalName,
        }),
      });
      appendSentMessage(msg);
    } catch (err: any) {
      setChatErr(err.message || 'Tải tệp lên thất bại');
    } finally {
      e.target.value = '';
    }
  };

  const handleRecall = async (msgId: string) => {
    try {
      const updated = await apiFetch(`/api/chat/messages/${msgId}/recall`, { method: 'POST' });
      if (updated?.id) {
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      }
    } catch (e: any) {
      setChatErr(e.message || 'Không thể thu hồi tin nhắn');
    }
  };

  const handleReact = async (msgId: string, emoji: string) => {
    try {
      const updated = await apiFetch(`/api/chat/messages/${msgId}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
      if (updated?.id) {
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      }
    } catch (e: any) {
      setChatErr(e.message || 'Không thể thả cảm xúc');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setChatErr('');
    try {
      const room = await apiFetch('/api/chat/rooms/group', {
        method: 'POST',
        body: JSON.stringify({ name: groupName.trim(), memberIds: selectedMembers }),
      });
      setShowNewGroup(false);
      setGroupName('');
      setSelectedMembers([]);
      await loadRooms();
      setActiveRoom(room);
      setMobileShowChat(true);
    } catch (e: any) {
      setChatErr(e.message || 'Không thể tạo nhóm chat');
    }
  };

  const startDirectChat = async (targetUserId: string) => {
    setChatErr('');
    try {
      const room = await apiFetch('/api/chat/rooms/direct', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      await loadRooms();
      setActiveRoom(room);
      setMobileShowChat(true);
    } catch (e: any) {
      setChatErr(e.message || 'Không thể mở trò chuyện riêng');
    }
  };

  const changeStatus = async (status: string) => {
    const prev = workStatus;
    setWorkStatus(status);
    try {
      await apiFetch('/api/chat/status', {
        method: 'POST',
        body: JSON.stringify({ workStatus: status }),
      });
    } catch (e: any) {
      setWorkStatus(prev);
      setChatErr(e.message || 'Không thể đổi trạng thái');
    }
  };

  const getRoomTitle = (room: any) => {
    if (room.name) return room.name;
    const other = room.members?.find((m: any) => m.userId !== currentUser.id);
    return other?.user?.fullName || 'Chat trực tiếp';
  };

  return (
    <div className="h-[calc(100dvh-10.5rem)] md:h-[calc(100vh-8rem)] bg-white border border-slate-200 rounded-xl overflow-hidden flex shadow-sm">
      {/* Left Room & Colleague List */}
      <div className={`w-full md:w-72 border-r border-slate-200 flex-col bg-slate-50/70 ${mobileShowChat ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-3.5 border-b border-slate-200 space-y-2.5 bg-white">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900">Chat Nội Bộ</span>
            <button
              onClick={() => setShowNewGroup(true)}
              className="p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100"
              title="Tạo nhóm chat mới"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <select
            value={workStatus}
            onChange={(e) => changeStatus(e.target.value)}
            className="w-full text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                ● {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100/70">
            Nhóm & Hội thoại
          </div>
          {rooms.map((r) => (
            <button
              key={r.id}
              onClick={() => {
                setActiveRoom(r);
                setMobileShowChat(true);
              }}
              className={`w-full text-left px-3.5 py-3 flex items-start gap-2.5 transition ${
                activeRoom?.id === r.id ? 'bg-blue-50/90 border-l-2 border-blue-600' : 'hover:bg-slate-100/80'
              }`}
            >
              <div className="w-9 h-9 rounded-lg bg-slate-800 text-white flex items-center justify-center text-xs font-bold shrink-0">
                {r.type === 'GROUP' ? <Users className="w-4 h-4" /> : getRoomTitle(r).slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-900 truncate">{getRoomTitle(r)}</div>
                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                  {(() => {
                    const last = r.messages?.[0];
                    if (!last) return 'Chưa có tin nhắn';
                    if (last.messageType === 'STICKER' && !last.isRecalled) {
                      try {
                        const s = JSON.parse(last.content);
                        return `[Sticker] ${s.label || ''}`;
                      } catch {}
                    }
                    return last.content;
                  })()}
                </div>
              </div>
            </button>
          ))}

          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100/70">
            Danh bạ công ty ({allUsers.length})
          </div>
          {allUsers
            .filter((u) => u.id !== currentUser.id)
            .map((u) => (
              <button
                key={u.id}
                onClick={() => startDirectChat(u.id)}
                className="w-full text-left px-3.5 py-2 flex items-center justify-between hover:bg-slate-100 text-xs"
              >
                <span className="font-medium text-slate-700 truncate">{u.fullName}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                    u.workStatus === 'ONLINE'
                      ? 'bg-emerald-100 text-emerald-700'
                      : u.workStatus === 'OFFLINE'
                      ? 'bg-slate-100 text-slate-400'
                      : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {u.workStatus}
                </span>
              </button>
            ))}
        </div>
      </div>

      {/* Right Chat Stream */}
      <div className={`flex-1 flex-col bg-white min-w-0 ${mobileShowChat ? 'flex' : 'hidden md:flex'}`}>
        {activeRoom ? (
          <>
            <div className="px-3 md:px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowChat(false)}
                  className="md:hidden px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold shrink-0"
                >
                  ← DS
                </button>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">{getRoomTitle(activeRoom)}</h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    {activeRoom.members?.length || 2} thành viên · LAN & Mobile
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={searchQ}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSearchQ(val);
                      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
                      searchTimerRef.current = setTimeout(() => {
                        loadMessages(activeRoom.id, val);
                      }, 300);
                    }}
                    placeholder="Tìm tin..."
                    className="pl-8 pr-2.5 py-1 text-xs border border-slate-200 rounded-lg bg-slate-50 w-28 sm:w-44"
                  />
                </div>
              </div>
            </div>

            {chatErr && (
              <div className="mx-4 mt-2 p-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between">
                <span>{chatErr}</span>
                <button onClick={() => setChatErr('')} className="font-semibold hover:underline">Đóng</button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
              {messages.map((m) => {
                const isMe = m.senderId === currentUser.id;
                let reactions: Record<string, string[]> = {};
                if (m.reactionsJson) {
                  try {
                    reactions = JSON.parse(m.reactionsJson);
                  } catch {
                    reactions = {};
                  }
                }
                let stickerObj: any = null;
                if (m.messageType === 'STICKER' && !m.isRecalled) {
                  try {
                    stickerObj = JSON.parse(m.content);
                  } catch {}
                }

                return (
                  <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                    {!isMe && (
                      <span className="text-[11px] font-semibold text-slate-500 mb-0.5 ml-1">
                        {m.sender?.fullName}
                      </span>
                    )}
                    <div className="group flex items-end gap-1.5 max-w-[75%]">
                      {isMe && !m.isRecalled && (
                        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition">
                          <button
                            onClick={() => handleRecall(m.id)}
                            className="p-1 text-slate-400 hover:text-red-600"
                            title="Thu hồi tin nhắn"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setReplyTo(m)}
                            className="p-1 text-slate-400 hover:text-blue-600"
                            title="Trả lời"
                          >
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      <div
                        className={`rounded-xl px-3.5 py-2 text-sm shadow-xs ${
                          m.isRecalled
                            ? 'bg-slate-100 text-slate-400 italic border border-slate-200'
                            : stickerObj
                            ? `${stickerObj.bg} border border-slate-200`
                            : isMe
                            ? 'bg-blue-600 text-white'
                            : 'bg-white text-slate-800 border border-slate-200'
                        }`}
                      >
                        {m.replyTo && !m.isRecalled && (
                          <div
                            className={`mb-1.5 px-2.5 py-1.5 rounded-lg text-[11px] border-l-2 ${
                              isMe
                                ? 'bg-blue-700/60 border-blue-200 text-blue-50'
                                : 'bg-slate-100 border-blue-500 text-slate-600'
                            }`}
                          >
                            <div className="font-bold truncate">{m.replyTo.sender?.fullName || 'Tin nhắn'}</div>
                            <div className="truncate opacity-90">
                              {m.replyTo.isRecalled
                                ? 'Tin nhắn đã được thu hồi'
                                : m.replyTo.messageType === 'STICKER'
                                ? '[Sticker]'
                                : m.replyTo.content}
                            </div>
                          </div>
                        )}
                        {stickerObj ? (
                          <div className="flex flex-col items-center px-3 py-1">
                            <span className="text-4xl">{stickerObj.emoji}</span>
                            <span className="text-xs font-bold mt-1">{stickerObj.label}</span>
                          </div>
                        ) : m.messageType === 'IMAGE' && !m.isRecalled ? (
                          <img
                            src={`${getApiBase()}${m.attachmentUrl}`}
                            alt={m.attachmentName}
                            className="max-w-xs rounded-lg"
                          />
                        ) : m.messageType === 'FILE' && !m.isRecalled ? (
                          <a
                            href={`${getApiBase()}${m.attachmentUrl}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-2 underline font-medium"
                          >
                            <FileText className="w-4 h-4" />
                            {m.attachmentName}
                          </a>
                        ) : (
                          <div className="whitespace-pre-wrap">{m.content}</div>
                        )}

                        {Object.keys(reactions).length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {Object.entries(reactions).map(([emo, uids]) => (
                              <span
                                key={emo}
                                className="text-[11px] px-1.5 py-0.5 rounded-full bg-white/90 text-slate-700 border border-slate-200"
                              >
                                {emo} {uids.length}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {!isMe && !m.isRecalled && (
                        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition">
                          {REACTIONS.slice(0, 3).map((emo) => (
                            <button
                              key={emo}
                              onClick={() => handleReact(m.id, emo)}
                              className="text-xs hover:scale-125 transition px-0.5"
                            >
                              {emo}
                            </button>
                          ))}
                          <button
                            onClick={() => setReplyTo(m)}
                            className="p-1 text-slate-400 hover:text-blue-600"
                            title="Trả lời"
                          >
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-0.5 px-1 inline-flex items-center gap-1 tabular-nums">
                      {new Date(m.createdAt).toLocaleTimeString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {isMe && <CheckCheck className="w-3 h-3 text-blue-500" />}
                    </span>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Reply Banner */}
            {replyTo && (
              <div className="px-4 py-1.5 bg-blue-50 border-t border-blue-100 flex items-center justify-between text-xs text-blue-800">
                <span className="truncate">
                  Đang trả lời <b>{replyTo.sender?.fullName}</b>: {replyTo.content}
                </span>
                <button onClick={() => setReplyTo(null)} className="text-blue-600 font-semibold">
                  Hủy
                </button>
              </div>
            )}

            {/* Sticker Drawer */}
            {showStickers && (
              <div className="p-3 bg-white border-t border-slate-200 grid grid-cols-3 sm:grid-cols-6 gap-2">
                {STICKERS.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => sendSticker(s)}
                    className={`p-2 rounded-lg ${s.bg} hover:opacity-90 flex flex-col items-center text-xs font-semibold`}
                  >
                    <span className="text-2xl">{s.emoji}</span>
                    <span className="mt-1">{s.label}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Typing Indicator */}
            {Object.keys(typingUsers).length > 0 && (
              <div className="px-4 py-1.5 bg-slate-50 border-t border-slate-100 text-[11px] text-blue-600 font-medium flex items-center gap-1.5">
                <span className="inline-flex gap-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce [animation-delay:0.15s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce [animation-delay:0.3s]" />
                </span>
                <span>
                  {Object.values(typingUsers)
                    .map((v) => v.fullName)
                    .join(', ')}{' '}
                  đang soạn tin...
                </span>
              </div>
            )}

            {/* Compose Bar */}
            <form onSubmit={sendText} className="p-3 border-t border-slate-200 bg-white flex items-center gap-2">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                title="Gửi ảnh / tệp qua LAN"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowStickers(!showStickers)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                title="Sticker nội bộ"
              >
                <Smile className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => {
                  const val = e.target.value;
                  setInput(val);
                  if (val.trim() && activeRoom && Date.now() - lastTypingEmitRef.current > 1200) {
                    lastTypingEmitRef.current = Date.now();
                    socketRef.current?.emit('typing', {
                      roomId: activeRoom.id,
                      fullName: currentUser.fullName,
                    });
                    apiFetch(`/api/chat/rooms/${activeRoom.id}/typing`, { method: 'POST' }).catch(() => {});
                  }
                }}
                placeholder="Nhập tin nhắn... (@ để nhắc tên, Enter để gửi)"
                className="flex-1 px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Send className="w-4 h-4" />
                Gửi
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
            Chọn một cuộc trò chuyện để bắt đầu
          </div>
        )}
      </div>

      {/* New Group Modal */}
      {showNewGroup && (
        <div className="fixed inset-0 bg-slate-950/60 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleCreateGroup}
            className="bg-white rounded-xl max-w-md w-full p-6 border border-slate-200 shadow-xl space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">Tạo nhóm Chat mới</h3>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Tên nhóm (VD: Team Sale Q1, Nhóm Dự Án...)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Tìm đồng nghiệp theo tên, mã NV, phòng ban..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs"
              />
            </div>
            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg p-2 space-y-2">
              {(() => {
                const q = memberSearch.trim().toLowerCase();
                const filtered = allUsers.filter(
                  (u) =>
                    u.id !== currentUser.id &&
                    (!q ||
                      u.fullName.toLowerCase().includes(q) ||
                      u.employeeCode.toLowerCase().includes(q) ||
                      (u.department?.name || '').toLowerCase().includes(q)),
                );
                const teamUsers = filtered.filter(
                  (u) => currentUser.departmentId && u.departmentId === currentUser.departmentId,
                );
                const otherUsers = filtered.filter(
                  (u) => !currentUser.departmentId || u.departmentId !== currentUser.departmentId,
                );
                const renderItem = (u: any) => (
                  <label
                    key={u.id}
                    className="flex items-center justify-between text-xs p-1.5 hover:bg-slate-50 rounded cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedMembers.includes(u.id)}
                        onChange={(e) =>
                          setSelectedMembers((prev) =>
                            e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id),
                          )
                        }
                      />
                      <span className="font-medium text-slate-800">{u.fullName}</span>
                      <span className="text-slate-400 font-mono">({u.employeeCode})</span>
                    </span>
                    <span className="text-[10px] text-slate-400 truncate max-w-[120px]">
                      {u.department?.name || ''}
                    </span>
                  </label>
                );

                return (
                  <>
                    {teamUsers.length > 0 && (
                      <div>
                        <div className="px-1.5 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50/70 rounded">
                          Cùng Team / Nhóm của bạn ({teamUsers.length})
                        </div>
                        <div className="mt-1 space-y-0.5">{teamUsers.map(renderItem)}</div>
                      </div>
                    )}
                    {otherUsers.length > 0 && (
                      <div>
                        <div className="px-1.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 rounded">
                          Nhân sự khác trong công ty ({otherUsers.length})
                        </div>
                        <div className="mt-1 space-y-0.5">{otherUsers.map(renderItem)}</div>
                      </div>
                    )}
                    {filtered.length === 0 && (
                      <div className="text-center text-xs text-slate-400 py-4">Không tìm thấy nhân sự phù hợp</div>
                    )}
                  </>
                );
              })()}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowNewGroup(false);
                  setMemberSearch('');
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Tạo nhóm
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

const API_BASE =
  typeof window !== 'undefined'
    ? ''
    : process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';

export function getApiBase() {
  return API_BASE;
}

export function getSocketConfig(): { url: string; transports: ('polling' | 'websocket')[] } {
  if (typeof window === 'undefined') {
    return { url: API_BASE, transports: ['polling', 'websocket'] };
  }
  const { protocol, hostname } = window.location;
  const isLocalHttp =
    protocol === 'http:' &&
    (hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('10.') ||
      hostname.startsWith('172.'));
  if (isLocalHttp) {
    return { url: `http://${hostname}:4000`, transports: ['websocket', 'polling'] };
  }
  return { url: '', transports: ['polling'] };
}

export function getMobileDeviceId(): string {
  if (typeof window === 'undefined') return '';
  let id = localStorage.getItem('lan_hr_device_id');
  if (!id) {
    id = 'mob_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem('lan_hr_device_id', id);
  }
  return id;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('lan_hr_token') : null;
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Lỗi kết nối máy chủ' }));
    throw new Error(err.message || `HTTP ${res.status}`);
  }
  return res.json();
}

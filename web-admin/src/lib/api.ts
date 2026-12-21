const API_BASE =
  typeof window !== 'undefined'
    ? `${window.location.protocol}//${window.location.hostname}:4000`
    : process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export function getApiBase() {
  return API_BASE;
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

import type { KeyValueStore } from './storage';

export type AppMode = 'demo' | 'device';

export interface AppSettings {
  mode: AppMode;
  host: string; // Raspberry Pi의 IP 주소
  port: number;
}

export const DEFAULT_SETTINGS: AppSettings = { mode: 'demo', host: '', port: 8000 };
const KEY = 'emg-assist.settings.v1';

export async function loadSettings(kv: KeyValueStore): Promise<AppSettings> {
  try {
    const raw = await kv.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      mode: parsed.mode === 'device' ? 'device' : 'demo',
      host: typeof parsed.host === 'string' ? parsed.host : '',
      port: validatePort(parsed.port) ?? DEFAULT_SETTINGS.port,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(kv: KeyValueStore, settings: AppSettings): Promise<void> {
  await kv.setItem(KEY, JSON.stringify(settings));
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const HOSTNAME = /^(?=.{1,253}$)([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/** IPv4 주소 또는 호스트 이름(예: raspberrypi.local)이면 true. http:// 같은 앞부분이나 공백은 거부한다. */
export function validateHost(host: string): boolean {
  const h = host.trim();
  if (!h) return false;
  if (/^\d+(\.\d+)*$/.test(h)) return IPV4.test(h); // 숫자와 점으로만 되어 있으면 IP 형식이어야 함
  return HOSTNAME.test(h);
}

/** 1~65535 정수면 그 값을, 아니면 null */
export function validatePort(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value.trim()) : typeof value === 'number' ? value : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
}

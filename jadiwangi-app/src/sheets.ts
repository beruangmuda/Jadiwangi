import type { Profile } from './profiles';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { Book, MonthRecord, PayrollRecord } from './data';

export type Connection = { endpoint: string; token: string };
type Action =
  | { action: 'list' }
  | { action: 'saveProfile'; profile: Profile; create: boolean }
  | { action: 'savePayroll'; payroll: Omit<PayrollRecord, 'id'> }
  | { action: 'saveMonth'; month: MonthRecord };

const storeKey = 'jadiwangi.payroll.connection.v1';
const endpointPattern = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
const tokenPattern = /^[A-Za-z0-9_-]{14,128}$/;

export function validConnection({ endpoint, token }: Connection) {
  return endpointPattern.test(endpoint.trim()) && tokenPattern.test(token.trim());
}

export async function loadConnection(): Promise<Connection | null> {
  if (Platform.OS === 'web') return null;
  const stored = await SecureStore.getItemAsync(storeKey);
  if (!stored) return null;
  const config = JSON.parse(stored) as Connection;
  return typeof config.endpoint === 'string' && typeof config.token === 'string' && validConnection(config) ? config : null;
}

export async function storeConnection(config: Connection | null) {
  if (Platform.OS === 'web') return;
  if (config) {
    await SecureStore.setItemAsync(storeKey, JSON.stringify(config), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  } else {
    await SecureStore.deleteItemAsync(storeKey);
  }
}

export async function readOrWrite(config: Connection, action: Action): Promise<Book> {
  if (!validConnection(config)) throw new Error('Periksa alamat web app dan kunci akses Google Sheets.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch(config.endpoint.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...action, token: config.token.trim() }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Google Sheets tidak dapat diakses. Cek tautan deployment.');
    const body = await response.json();
    if (!body?.ok) throw new Error(typeof body?.error === 'string' ? body.error : 'Permintaan Google Sheets gagal.');
    if (!Array.isArray(body.data?.payroll) || !Array.isArray(body.data?.months)) {
      throw new Error('Format jawaban Google Sheets tidak didukung.');
    }
    return { ...body.data, archives: Array.isArray(body.data.archives) ? body.data.archives : [] } as Book;
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('Tautan belum mengarah ke web app Google Apps Script yang aktif.');
    if (error instanceof Error && error.name === 'AbortError') throw new Error('Koneksi Google Sheets terlalu lama. Coba lagi.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

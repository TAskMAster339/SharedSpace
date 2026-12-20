import { apiRequest } from './client';
import { useAuthStore } from '../store/authStore';
export function media<T>(Action: string, data: object = {}, keepalive = false) {
  const token = useAuthStore.getState().accessToken;
  if (!token) return Promise.reject(new Error('Войдите в аккаунт'));
  return apiRequest<T>('/media', {
    method: 'POST',
    token,
    body: JSON.stringify({ ...data, Action }),
    keepalive,
  });
}
export function deviceID() {
  const key = 'sharedspace-device';
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}

export let streamConnected = false;
export function setStreamConnected(connected: boolean) {
  streamConnected = connected;
}

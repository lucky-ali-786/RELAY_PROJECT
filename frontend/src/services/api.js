import axios from 'axios';

let memorySessionToken = null;

export function setMemorySessionToken(token) {
  memorySessionToken = token || null;
}

export function getMemorySessionToken() {
  return memorySessionToken;
}

const resolvedBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export const api = axios.create({
  baseURL: resolvedBaseUrl,
  withCredentials: true,
  headers: {
    'X-Requested-With': 'RelayClient',
  },
  timeout: 15000,
});

api.interceptors.request.use((cfg) => {
  if (memorySessionToken && !cfg.headers.Authorization) {
    cfg.headers.Authorization = `Bearer ${memorySessionToken}`;
  }
  return cfg;
});

export function extractApiError(err, fallback = 'Something went wrong. Please try again.') {
  return err?.response?.data?.error || err?.message || fallback;
}

import axios from 'axios';

export const TOKEN_KEY = 'relationsync_token';

// One shared client: base URL, auth header and session-expiry handling live here,
// so pages just call api.get('/api/...') without touching localStorage.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  timeout: 90_000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  onUnauthorized = handler;
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url: string = error.config?.url || '';
    // An expired/invalid token anywhere logs the user out (but not a failed login attempt)
    if (status === 401 && !url.startsWith('/api/auth/') && localStorage.getItem(TOKEN_KEY)) {
      onUnauthorized?.();
    }
    return Promise.reject(error);
  }
);

export const getErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
    const data = error.response?.data as { message?: string; error?: string; details?: string[] } | undefined;
    if (data?.details?.length) return data.details.join('. ');
    if (data?.message) return data.message;
    if (data?.error) return data.error;
    if (!error.response) return 'Cannot reach the server. Check your connection and try again.';
  }
  return fallback;
};

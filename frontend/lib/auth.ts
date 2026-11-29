import { api, ApiRequestError, getApiBaseUrl } from './api';
import { clearAuthSession, markSignedOut, session } from './session';

// Authentication utilities
export interface User {
  id: string;
  name: string;
  email: string;
  token: string;
  sessionKey?: number;
  profile?: any; // Full profile data
}

export { AUTH_STORAGE_KEY, PROFILE_STORAGE_KEY, clearAuthSession } from './session';

function announceSuccessfulAuth(): void {
  if (typeof window === 'undefined') return;
  markSignedOut(false);
  const bridge = (window as Window & { ReactNativeWebView?: { postMessage: (message: string) => void } }).ReactNativeWebView;
  bridge?.postMessage(JSON.stringify({ type: 'auth-success' }));
}

export async function register(name: string, email: string, password: string, requestId: string, code: string, profile: unknown): Promise<User> {
  try {
    const response = await api.register({ name, email, password, requestId, code, profile });

    const user: User = {
      id: response.user.id,
      name: response.user.name,
      email: response.user.email,
      token: response.access_token, // Backend returns access_token
    };

    session.set(response, getApiBaseUrl());
    announceSuccessfulAuth();
    return user;
  } catch (error) {
    if (!(error instanceof ApiRequestError) || error.statusCode >= 500) {
      console.error('Register API error:', error instanceof Error ? error.message : String(error));
    }
    if (error instanceof ApiRequestError) throw error;
    throw new Error(error instanceof Error ? error.message : 'Registration failed');
  }
}

export async function login(email: string, password: string): Promise<User> {
  try {
    const response = await api.login({ email, password });

    const user: User = {
      id: response.user.id,
      name: response.user.name,
      email: response.user.email,
      token: response.access_token, // Backend returns access_token
    };

    session.set(response, getApiBaseUrl());
    announceSuccessfulAuth();
    return user;
  } catch (error) {
    if (!(error instanceof ApiRequestError) || error.statusCode >= 500) {
      console.error('Login API error:', error instanceof Error ? error.message : String(error));
    }
    if (error instanceof ApiRequestError) throw error;
    throw new Error(error instanceof Error ? error.message : 'Login failed');
  }
}

/** Returns the emailed-code challenge, or null when signed in directly (local development admin). */
export async function loginAsAdmin(username: string, password: string): Promise<{requestId: string; email: string} | null> {
  const response = await api.adminLogin({username, password});
  if ('twoFactorRequired' in response) return {requestId: response.requestId, email: response.email};
  // Only the local development admin may skip the emailed code; anywhere else a code-less session is refused.
  if (!['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) {
    await api.logout().catch(() => undefined);
    throw new Error('Email verification is not available on the server yet. Sign-in was stopped; try again in a few minutes.');
  }
  session.set(response, getApiBaseUrl());
  announceSuccessfulAuth();
  return null;
}

export async function verifyAdminCode(requestId: string, code: string): Promise<void> {
  session.set(await api.adminLoginVerify({requestId, code}), getApiBaseUrl());
  announceSuccessfulAuth();
}

export async function loginWithGoogle(idToken: string): Promise<User> {
  const response = await api.googleLogin(idToken);
  session.set(response, getApiBaseUrl());
  announceSuccessfulAuth();
  return {
    id: response.user.id,
    name: response.user.name,
    email: response.user.email,
    token: response.access_token,
  };
}

export async function registerWithGoogle(data: {
  idToken: string;
  password: string;
  requestId: string;
  code: string;
  name: string;
  profile: unknown;
}): Promise<User> {
  const response = await api.googleRegister(data);
  session.set(response, getApiBaseUrl());
  announceSuccessfulAuth();
  return {
    id: response.user.id,
    name: response.user.name,
    email: response.user.email,
    token: response.access_token,
  };
}

export async function logout() {
  const deviceId = typeof window === 'undefined' ? null : localStorage.getItem('physiquequest-push-device');
  try {
    if (deviceId) {
      await api.revokePushDevice(deviceId);
      localStorage.removeItem('physiquequest-push-device');
    }
    await api.logout();
  } catch {
    // The local session must still end when the server cannot be reached.
  } finally {
    clearAuthSession();
    markSignedOut(true);
  }
}

export function getCurrentUser(): User | null {
  if (typeof window === 'undefined') return null;

  return session.current(getApiBaseUrl());
}

export function isAuthenticated(): boolean {
  const user = session.current(getApiBaseUrl());
  return Boolean(user?.token || user?.offlineOnly);
}

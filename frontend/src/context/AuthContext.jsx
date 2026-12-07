import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, extractApiError, setMemorySessionToken } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [safeMode, setSafeMode] = useState(true);
  const [testDeliveryTarget, setTestDeliveryTarget] = useState('');
  const [demoFastFollowUp, setDemoFastFollowUp] = useState(true);
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const { data } = await api.get('/api/auth/me');
      setUser(data.authenticated ? data.user : null);
      setSafeMode(data.safeMode !== false);
      setTestDeliveryTarget(data.testDeliveryTarget || data.user?.email || '');
      setDemoFastFollowUp(Boolean(data.demoFastFollowUp));
      setGoogleOAuthConfigured(Boolean(data.googleOAuthConfigured));
      return data.authenticated ? data.user : null;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const signInAsDemo = useCallback(async () => {
    const { data } = await api.post('/api/auth/demo');
    if (data.token) {
      setMemorySessionToken(data.token);
    }
    setUser(data.user);
    setSafeMode(data.safeMode !== false);
    setTestDeliveryTarget(data.testDeliveryTarget || data.user?.email || '');
    setDemoFastFollowUp(Boolean(data.demoFastFollowUp));
    return data.user;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const { data } = await api.get('/api/auth/google/url');
    if (!data.configured || !data.url) {
      return {
        configured: false,
        message:
          data.message ||
          'Google sign-in is not configured in this environment. Use Continue as Demo User to explore immediately.',
      };
    }

    const popup = window.open(data.url, 'relay_google_oauth', 'width=540,height=660');
    if (!popup) {
      return {
        configured: true,
        error: 'Please allow popups for this site to continue with Google.',
      };
    }
    return { configured: true, opened: true };
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
    }
    setMemorySessionToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const current = await refreshSession();
      if (!active) return;
      const params = new URLSearchParams(window.location.search);
      if (!current && params.get('autostart') === '1') {
        try {
          await signInAsDemo();
        } catch {
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshSession, signInAsDemo]);

  useEffect(() => {
    const handleMessage = (event) => {
      const origin = event.origin || '';
      if (
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost') &&
        origin !== window.location.origin
      ) {
        return;
      }
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        if (event.data.token) {
          setMemorySessionToken(event.data.token);
        }
        refreshSession();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [refreshSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        safeMode,
        testDeliveryTarget,
        demoFastFollowUp,
        googleOAuthConfigured,
        refreshSession,
        signInAsDemo,
        signInWithGoogle,
        logout,
        extractApiError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

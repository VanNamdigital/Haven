import Keycloak from 'keycloak-js';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import axios from 'axios';

type UserProfile = {
  id: string;
  name: string;
  email: string;
  roles: string[];
  preferences?: Record<string, unknown>;
};

type AuthContextValue = {
  ready: boolean;
  authError: boolean;
  authenticated: boolean;
  token: string | null;
  profile: UserProfile | null;
  login: () => Promise<void>;
  retry: () => void;
  logout: () => Promise<void>;
  updatePreferences: (preferences: Record<string, unknown>) => Promise<void>;
};

const runtimeConfig = (window as Window & { __DMS_CONFIG__?: Record<string, string> }).__DMS_CONFIG__ ?? {};

function getKeycloakUrl(): string {
  return runtimeConfig.KEYCLOAK_URL ?? 'http://localhost:8080';
}

function createKeycloak(): Keycloak {
  return new Keycloak({
    url: getKeycloakUrl(),
    realm: runtimeConfig.KEYCLOAK_REALM ?? 'dms',
    clientId: runtimeConfig.KEYCLOAK_CLIENT_ID ?? 'dms-web',
  });
}

let keycloak = createKeycloak();
let keycloakInitPromise: Promise<boolean> | null = null;
let onTokenExpiredHandler: (() => void) | undefined;

function waitForSessionInit(pending: Promise<boolean>): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Session initialization timed out.')), 15000);
    pending.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });
}

function initKeycloak(): Promise<boolean> {
  keycloakInitPromise ??= waitForSessionInit(keycloak
    .init({
      onLoad: 'check-sso',
      pkceMethod: 'S256',
      checkLoginIframe: false,
      silentCheckSsoRedirectUri: `${window.location.origin}/silent-check-sso.html`,
      silentCheckSsoFallback: true,
    }))
    .catch((error: unknown) => {
      document.querySelectorAll('iframe[title="keycloak-silent-check-sso"]').forEach(frame => frame.remove());
      keycloak.onTokenExpired = undefined;
      keycloak = createKeycloak();
      keycloak.onTokenExpired = onTokenExpiredHandler;
      keycloakInitPromise = null;
      throw error;
    });

  return keycloakInitPromise;
}

async function startLogin(): Promise<void> {
  const isAuthenticated = await initKeycloak();
  if (!isAuthenticated || !keycloak.authenticated) {
    await keycloak.login();
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toProfile(raw: Record<string, unknown>, previous?: UserProfile | null): UserProfile {
  return {
    id: String(raw.id ?? previous?.id ?? ''),
    name: String(raw.name ?? previous?.name ?? ''),
    email: String(raw.email ?? previous?.email ?? ''),
    roles: Array.isArray(raw.roles) ? raw.roles.map(String) : previous?.roles ?? [],
    preferences: raw.preferences && typeof raw.preferences === 'object' && !Array.isArray(raw.preferences)
      ? (raw.preferences as Record<string, unknown>)
      : previous?.preferences ?? {},
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<AuthContextValue['profile']>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let mounted = true;
    setReady(false);
    setAuthError(false);

    initKeycloak()
      .then(async (isAuthenticated: boolean) => {
        if (!mounted) {
          return;
        }

        if (isAuthenticated && keycloak.token) {
          await keycloak.updateToken(30);
          if (!mounted) return;
          setToken(keycloak.token);
          api.defaults.headers.common.Authorization = `Bearer ${keycloak.token}`;

          try {
            const response = await api.get('/auth/me');
            if (!mounted) return;
            const user = response.data?.data ?? response.data;
            setProfile(toProfile(user));
            setAuthenticated(true);
          } catch (error) {
            if (!mounted) return;
            setProfile(null);
            setAuthenticated(false);
            setToken(null);
            delete api.defaults.headers.common.Authorization;
            // A network/API failure does not establish that the SSO session is invalid.
            const rejectedSession = axios.isAxiosError(error) && error.response?.status === 401;
            if (rejectedSession) keycloak.clearToken();
            setAuthError(!rejectedSession);
          }
        } else {
          setAuthenticated(false);
          setToken(null);
          delete api.defaults.headers.common.Authorization;
        }

        setReady(true);
      })
      .catch(() => {
        if (mounted) {
          setProfile(null);
          setToken(null);
          delete api.defaults.headers.common.Authorization;
          setAuthError(true);
          setReady(true);
          setAuthenticated(false);
        }
      });

    onTokenExpiredHandler = async () => {
      try {
        const refreshed = await keycloak.updateToken(30);
        if (!mounted) return;
        if (refreshed && keycloak.token) {
          setToken(keycloak.token);
          api.defaults.headers.common.Authorization = `Bearer ${keycloak.token}`;
        }
      } catch {
        if (!mounted) return;
        setAuthenticated(false);
        setProfile(null);
        setToken(null);
        delete api.defaults.headers.common.Authorization;
        if (keycloak.authenticated) setAuthError(true);
        else await startLogin();
      }
    };
    keycloak.onTokenExpired = onTokenExpiredHandler;

    return () => {
      mounted = false;
    };
  }, [attempt]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      authError,
      authenticated,
      token,
      profile,
      login: startLogin,
      retry: () => setAttempt((current) => current + 1),
      logout: async () => {
        await keycloak.logout({ redirectUri: window.location.origin });
      },
      updatePreferences: async (preferences: Record<string, unknown>) => {
        const response = await api.patch('/users/me/preferences', { preferences });
        const user = response.data?.data ?? response.data;
        setProfile((current) => toProfile(user, current));
      },
    }),
    [authError, authenticated, profile, ready, token],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }

  return context;
}

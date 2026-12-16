import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, isDemoMode, isFirebaseConfigured } from '../config/firebase';
import { subscribeToUserProfile } from '../services/userService';
import { fetchBackendSession, syncDemoBackendSession } from '../services/authService';

const AuthContext = createContext(null);

function buildLocalProfile(backendUser) {
  return {
    uid: backendUser.uid || backendUser.userId,
    fullName: backendUser.fullName || backendUser.displayName || 'User',
    email: backendUser.email,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    onboardingCompleted: true,
    notificationPreferences: {
      inAppAlerts: true,
      pushEnabled: false,
      soundEnabled: true,
      vibrationEnabled: true,
    },
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshLocalSession = useCallback(async () => {
    const savedDemo = window.localStorage.getItem('meditrack_demo_session') === 'true';
    let sessionUser = await fetchBackendSession();

    if (!sessionUser && savedDemo) {
      try {
        sessionUser = await syncDemoBackendSession();
      } catch {
        sessionUser = {
          uid: 'demo-user',
          userId: 'demo-user',
          email: 'demo@meditrack.app',
          fullName: 'Demo User',
          displayName: 'Demo User',
          photoURL: '',
        };
      }
    }

    if (sessionUser) {
      const normalized = {
        uid: sessionUser.uid || sessionUser.userId,
        userId: sessionUser.userId || sessionUser.uid,
        email: sessionUser.email,
        displayName: sessionUser.fullName || sessionUser.displayName || 'User',
        photoURL: sessionUser.photoURL || '',
      };
      window.localStorage.setItem('meditrack_active_uid', normalized.uid);
      setUser(normalized);
      setUserProfile(buildLocalProfile(normalized));
    } else {
      window.localStorage.removeItem('meditrack_active_uid');
      setUser(null);
      setUserProfile(null);
    }
    setLoading(false);
    return sessionUser;
  }, []);

  useEffect(() => {
    if (isDemoMode) {
      refreshLocalSession();
      return;
    }

    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    let unsubProfile = null;
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      if (firebaseUser) {
        setUser(firebaseUser);
        unsubProfile = subscribeToUserProfile(firebaseUser.uid, (profile) => {
          setUserProfile(profile);
          setLoading(false);
        });
      } else {
        setUser(null);
        setUserProfile(null);
        setLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, [refreshLocalSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        loading,
        isFirebaseConfigured,
        refreshLocalSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

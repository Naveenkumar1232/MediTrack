import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, isDemoMode, isFirebaseConfigured } from '../config/firebase';
import { subscribeToUserProfile } from '../services/userService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isDemoMode) {
      const savedSession = window.localStorage.getItem('meditrack_demo_session');
      if (savedSession === 'true') {
        setUser({
          uid: 'demo-user',
          email: 'demo@meditrack.app',
          displayName: 'Demo User',
          photoURL: '',
        });
        setUserProfile({
          uid: 'demo-user',
          fullName: 'Demo User',
          email: 'demo@meditrack.app',
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          onboardingCompleted: true,
          notificationPreferences: {
            inAppAlerts: true,
            pushEnabled: false,
            soundEnabled: true,
            vibrationEnabled: true,
          },
        });
      }
      setLoading(false);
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
  }, []);

  return (
    <AuthContext.Provider value={{ user, userProfile, loading, isFirebaseConfigured }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

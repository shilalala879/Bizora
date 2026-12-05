import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  clampString,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  sanitizeAvatarUrl,
  sanitizeOptionalString,
  timestampToIso,
} from '../lib/firebase';
import type {Profile, ThemePreference} from '../types/database';
import {useTheme} from './ThemeContext';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isAuthReady: boolean;
  signInWithGoogle: () => Promise<{error: string | null}>;
  signInWithEmail: (email: string, password: string) => Promise<{error: string | null}>;
  signUpWithEmail: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<{error: string | null}>;
  signOut: () => Promise<{error: string | null}>;
  updateProfile: (updates: {
    full_name?: string;
    phone?: string | null;
    avatar_url?: string | null;
    theme_preference?: ThemePreference;
  }) => Promise<{error: string | null}>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: unknown, fallback: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as {code?: unknown}).code ?? '')
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled for this project yet. Please continue with Google.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 8 characters with uppercase, lowercase, and a number.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    default:
      return err instanceof Error ? err.message : fallback;
  }
}

function mapDocToProfile(data: Record<string, unknown>, uid: string): Profile {
  const themeRaw = data.theme_preference;
  const theme_preference: ThemePreference =
    themeRaw === 'light' || themeRaw === 'dark' || themeRaw === 'system'
      ? themeRaw
      : 'system';

  return {
    id: typeof data.id === 'string' ? data.id : uid,
    email: typeof data.email === 'string' ? data.email : null,
    full_name: typeof data.full_name === 'string' ? data.full_name : '',
    phone: typeof data.phone === 'string' ? data.phone : null,
    avatar_url: typeof data.avatar_url === 'string' ? data.avatar_url : null,
    theme_preference,
    created_at: timestampToIso(data.created_at),
    updated_at: timestampToIso(data.updated_at),
  };
}

export function AuthProvider({children}: {children: ReactNode}) {
  const {preference, setThemePreference} = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);

  const loadOrCreateProfile = useCallback(
    async (firebaseUser: User, overrideFullName?: string) => {
      const profilePath = `profiles/${firebaseUser.uid}`;
      const profileRef = doc(db, 'profiles', firebaseUser.uid);

      let snap;
      try {
        snap = await getDoc(profileRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, profilePath);
      }

      if (snap.exists()) {
        const mapped = mapDocToProfile(
          snap.data() as Record<string, unknown>,
          firebaseUser.uid
        );
        setProfile(mapped);
        setThemePreference(mapped.theme_preference);
        return;
      }

      const initialTheme: ThemePreference =
        preference === 'light' || preference === 'dark' || preference === 'system'
          ? preference
          : 'system';

      const newProfilePayload = {
        id: firebaseUser.uid,
        email: sanitizeOptionalString(firebaseUser.email, 254),
        full_name: clampString(
          overrideFullName?.trim() ||
            firebaseUser.displayName ||
            firebaseUser.email?.split('@')[0] ||
            'Owner',
          120
        ),
        phone: sanitizeOptionalString(firebaseUser.phoneNumber, 32),
        avatar_url: sanitizeAvatarUrl(firebaseUser.photoURL),
        theme_preference: initialTheme,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      };

      try {
        await setDoc(profileRef, newProfilePayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, profilePath);
      }

      const nowIso = new Date().toISOString();
      setProfile({
        id: newProfilePayload.id,
        email: newProfilePayload.email,
        full_name: newProfilePayload.full_name,
        phone: newProfilePayload.phone,
        avatar_url: newProfilePayload.avatar_url,
        theme_preference: newProfilePayload.theme_preference,
        created_at: nowIso,
        updated_at: nowIso,
      });
    },
    [preference, setThemePreference]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          await loadOrCreateProfile(firebaseUser);
        } catch (err) {
          console.error('Failed to load or initialize profile:', err);
        }
      } else {
        setProfile(null);
      }
      setIsAuthReady(true);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [loadOrCreateProfile]);

  const signInWithGoogle = useCallback(async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        await loadOrCreateProfile(result.user);
      }
      return {error: null};
    } catch (err) {
      return {error: formatFirebaseAuthError(err, 'Google sign-in failed. Please try again.')};
    }
  }, [loadOrCreateProfile]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        const result = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (result.user) {
          await loadOrCreateProfile(result.user);
        }
        return {error: null};
      } catch (err) {
        return {error: formatFirebaseAuthError(err, 'Could not sign in with email.')};
      }
    },
    [loadOrCreateProfile]
  );

  const signUpWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      try {
        const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (result.user) {
          const cleanName = clampString(fullName, 120);
          if (cleanName) {
            await firebaseUpdateProfile(result.user, {displayName: cleanName}).catch(() => undefined);
          }
          await loadOrCreateProfile(result.user, cleanName);
        }
        return {error: null};
      } catch (err) {
        return {error: formatFirebaseAuthError(err, 'Could not create your account.')};
      }
    },
    [loadOrCreateProfile]
  );

  const signOut = useCallback(async () => {
    try {
      await firebaseSignOut(auth);
      setUser(null);
      setProfile(null);
      return {error: null};
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Sign out failed.',
      };
    }
  }, []);

  const updateProfile = useCallback(
    async (updates: {
      full_name?: string;
      phone?: string | null;
      avatar_url?: string | null;
      theme_preference?: ThemePreference;
    }) => {
      if (!user) return {error: 'You must be signed in.'};

      const profilePath = `profiles/${user.uid}`;
      const profileRef = doc(db, 'profiles', user.uid);

      const payload: Record<string, unknown> = {
        updated_at: serverTimestamp(),
      };

      if (updates.full_name !== undefined) {
        payload.full_name = clampString(updates.full_name, 120);
      }
      if (updates.phone !== undefined) {
        payload.phone = sanitizeOptionalString(updates.phone, 32);
      }
      if (updates.avatar_url !== undefined) {
        payload.avatar_url = sanitizeAvatarUrl(updates.avatar_url);
      }
      if (updates.theme_preference !== undefined) {
        payload.theme_preference = updates.theme_preference;
      }

      try {
        await updateDoc(profileRef, payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, profilePath);
      }

      setProfile((prev) =>
        prev
          ? {
              ...prev,
              full_name:
                updates.full_name !== undefined
                  ? (payload.full_name as string)
                  : prev.full_name,
              phone:
                updates.phone !== undefined
                  ? (payload.phone as string | null)
                  : prev.phone,
              avatar_url:
                updates.avatar_url !== undefined
                  ? (payload.avatar_url as string | null)
                  : prev.avatar_url,
              theme_preference:
                updates.theme_preference !== undefined
                  ? updates.theme_preference
                  : prev.theme_preference,
              updated_at: new Date().toISOString(),
            }
          : prev
      );

      return {error: null};
    },
    [user]
  );

  const refreshProfile = useCallback(async () => {
    if (user) {
      await loadOrCreateProfile(user);
    }
  }, [user, loadOrCreateProfile]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isAuthReady,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        signOut,
        updateProfile,
        refreshProfile,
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

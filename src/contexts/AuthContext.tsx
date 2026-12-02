import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type {Session, User} from '@supabase/supabase-js';
import {supabase, isSupabaseConfigured} from '../lib/supabase';
import type {Profile, ThemePreference} from '../types/database';
import {useTheme} from './ThemeContext';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  isRecoveryMode: boolean;
  signUp: (params: {
    email: string;
    password: string;
    fullName: string;
  }) => Promise<{emailConfirmationRequired: boolean; error: string | null}>;
  signIn: (params: {
    email: string;
    password: string;
  }) => Promise<{error: string | null}>;
  signOut: () => Promise<{error: string | null}>;
  resendConfirmation: (email: string) => Promise<{error: string | null}>;
  requestPasswordReset: (email: string) => Promise<{error: string | null}>;
  updatePassword: (newPassword: string) => Promise<{error: string | null}>;
  updateProfile: (updates: {
    full_name?: string;
    phone?: string | null;
    avatar_url?: string | null;
    theme_preference?: ThemePreference;
  }) => Promise<{error: string | null}>;
  refreshProfile: () => Promise<void>;
  clearRecoveryMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({children}: {children: ReactNode}) {
  const {setThemePreference} = useTheme();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(false);

  const loadProfile = useCallback(
    async (authUser: User | null) => {
      if (!supabase || !authUser) {
        setProfile(null);
        return;
      }

      const {data, error} = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      if (!error && data) {
        const typed = data as Profile;
        setProfile(typed);
        if (typed.theme_preference) {
          setThemePreference(typed.theme_preference);
        }
        return;
      }

      // Defensive fallback if user existed before trigger or row was not yet visible
      if (!data) {
        const {data: inserted, error: insertErr} = await supabase
          .from('profiles')
          .upsert(
            {
              id: authUser.id,
              email: authUser.email ?? null,
              full_name: (authUser.user_metadata?.full_name as string | undefined) ?? '',
            },
            {onConflict: 'id'}
          )
          .select('*')
          .single();

        if (!insertErr && inserted) {
          setProfile(inserted as Profile);
        }
      }
    },
    [setThemePreference]
  );

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(async ({data}) => {
      if (!active) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        await loadProfile(data.session.user);
      }
      if (active) setLoading(false);
    });

    const {data: subscription} = supabase.auth.onAuthStateChange(
      async (event, nextSession) => {
        if (!active) return;
        setSession(nextSession);
        setUser(nextSession?.user ?? null);

        if (event === 'PASSWORD_RECOVERY') {
          setIsRecoveryMode(true);
        }

        if (nextSession?.user) {
          await loadProfile(nextSession.user);
        } else {
          setProfile(null);
        }
        setLoading(false);
      }
    );

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signUp = useCallback(
    async ({
      email,
      password,
      fullName,
    }: {
      email: string;
      password: string;
      fullName: string;
    }) => {
      if (!supabase) {
        return {
          emailConfirmationRequired: false,
          error: 'Supabase is not configured.',
        };
      }

      const redirectTo = `${window.location.origin}/login`;
      const {data, error} = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            full_name: fullName.trim(),
          },
        },
      });

      if (error) {
        return {emailConfirmationRequired: false, error: error.message};
      }

      const emailConfirmationRequired = Boolean(data.user && !data.session);
      return {emailConfirmationRequired, error: null};
    },
    []
  );

  const signIn = useCallback(
    async ({email, password}: {email: string; password: string}) => {
      if (!supabase) return {error: 'Supabase is not configured.'};
      const {error} = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      return {error: error ? error.message : null};
    },
    []
  );

  const signOut = useCallback(async () => {
    if (!supabase) return {error: null};
    const {error} = await supabase.auth.signOut();
    if (!error) {
      setSession(null);
      setUser(null);
      setProfile(null);
      setIsRecoveryMode(false);
    }
    return {error: error ? error.message : null};
  }, []);

  const resendConfirmation = useCallback(async (email: string) => {
    if (!supabase) return {error: 'Supabase is not configured.'};
    const {error} = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    return {error: error ? error.message : null};
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) return {error: 'Supabase is not configured.'};
    const {error} = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return {error: error ? error.message : null};
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!supabase) return {error: 'Supabase is not configured.'};
    const {error} = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (!error) {
      setIsRecoveryMode(false);
    }
    return {error: error ? error.message : null};
  }, []);

  const updateProfile = useCallback(
    async (updates: {
      full_name?: string;
      phone?: string | null;
      avatar_url?: string | null;
      theme_preference?: ThemePreference;
    }) => {
      if (!supabase || !user) return {error: 'You must be signed in.'};

      const {data, error} = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.id)
        .select('*')
        .single();

      if (error) return {error: error.message};
      if (data) {
        setProfile(data as Profile);
      }
      return {error: null};
    },
    [user]
  );

  const refreshProfile = useCallback(async () => {
    if (user) {
      await loadProfile(user);
    }
  }, [user, loadProfile]);

  const clearRecoveryMode = useCallback(() => {
    setIsRecoveryMode(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        isRecoveryMode,
        signUp,
        signIn,
        signOut,
        resendConfirmation,
        requestPasswordReset,
        updatePassword,
        updateProfile,
        refreshProfile,
        clearRecoveryMode,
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

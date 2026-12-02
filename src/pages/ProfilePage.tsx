import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {Camera, Loader2, Trash2, User as UserIcon} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useToast} from '../contexts/ToastContext';
import {supabase} from '../lib/supabase';
import {
  evaluatePasswordStrength,
  validateAvatarFile,
  validateConfirmPassword,
  validatePhone,
} from '../lib/validation';
import {PasswordStrengthMeter} from '../components/PasswordStrengthMeter';

export function ProfilePage() {
  const {user, profile, updateProfile, updatePassword} = useAuth();
  const {addToast} = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatar_url ?? null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
    setPhone(profile?.phone ?? '');
    setAvatarUrl(profile?.avatar_url ?? null);
  }, [profile]);

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !supabase || !user) return;

    const validationError = validateAvatarFile(file);
    if (validationError) {
      addToast({type: 'error', title: 'Invalid avatar file', description: validationError});
      return;
    }

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const filePath = `${user.id}/avatar-${Date.now()}.${ext}`;

    setUploadingAvatar(true);
    const {error: uploadErr} = await supabase.storage
      .from('avatars')
      .upload(filePath, file, {upsert: true, contentType: file.type});

    if (uploadErr) {
      setUploadingAvatar(false);
      addToast({
        type: 'error',
        title: 'Avatar upload failed',
        description: uploadErr.message,
      });
      return;
    }

    const {data: publicData} = supabase.storage.from('avatars').getPublicUrl(filePath);
    const nextUrl = publicData.publicUrl;

    const {error: saveErr} = await updateProfile({avatar_url: nextUrl});
    setUploadingAvatar(false);

    if (saveErr) {
      addToast({type: 'error', title: 'Could not save avatar', description: saveErr});
      return;
    }

    setAvatarUrl(nextUrl);
    addToast({type: 'success', title: 'Avatar updated'});
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    const {error} = await updateProfile({avatar_url: null});
    setUploadingAvatar(false);
    if (error) {
      addToast({type: 'error', title: 'Failed to remove avatar', description: error});
      return;
    }
    setAvatarUrl(null);
    addToast({type: 'success', title: 'Avatar removed'});
  };

  const handleProfileSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!fullName.trim() || fullName.trim().length < 2) {
      nextErrors.fullName = 'Full name must be at least 2 characters.';
    }
    const phoneErr = validatePhone(phone);
    if (phoneErr) nextErrors.phone = phoneErr;

    setProfileErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSavingProfile(true);
    const {error} = await updateProfile({
      full_name: fullName.trim(),
      phone: phone.trim() || null,
    });
    setSavingProfile(false);

    if (error) {
      addToast({type: 'error', title: 'Profile update failed', description: error});
      return;
    }

    addToast({type: 'success', title: 'Owner profile saved'});
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.isValid) {
      nextErrors.newPassword =
        'Password must be 8+ characters and include uppercase, lowercase, and a number.';
    }
    const confirmErr = validateConfirmPassword(newPassword, confirmPassword);
    if (confirmErr) nextErrors.confirmPassword = confirmErr;

    setPasswordErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSavingPassword(true);
    const {error} = await updatePassword(newPassword);
    setSavingPassword(false);

    if (error) {
      addToast({type: 'error', title: 'Password update failed', description: error});
      return;
    }

    setNewPassword('');
    setConfirmPassword('');
    addToast({type: 'success', title: 'Password updated'});
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Owner profile
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your personal contact details, avatar, and account password.
        </p>
      </div>

      {/* Avatar & Personal Details */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={fullName || 'Owner avatar'}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <UserIcon className="h-7 w-7 text-slate-400" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Profile photo
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                JPG, PNG, or WebP · Max 2 MB
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatarUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {uploadingAvatar ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
              <span>{avatarUrl ? 'Replace photo' : 'Upload photo'}</span>
            </button>
            {avatarUrl && (
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={handleRemoveAvatar}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-60 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleProfileSubmit} noValidate className="mt-6 space-y-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-full-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Full name
              </label>
              <input
                id="profile-full-name"
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setProfileErrors((prev) => ({...prev, fullName: ''}));
                }}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {profileErrors.fullName && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {profileErrors.fullName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="profile-phone"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Phone number
              </label>
              <input
                id="profile-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setProfileErrors((prev) => ({...prev, phone: ''}));
                }}
                placeholder="+91 98765 43210"
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {profileErrors.phone && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {profileErrors.phone}
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-email"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Account email (read-only)
            </label>
            <input
              id="profile-email"
              type="email"
              readOnly
              disabled
              value={user?.email ?? profile?.email ?? ''}
              className="mt-1.5 min-h-11 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
            >
              {savingProfile && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save profile</span>
            </button>
          </div>
        </form>
      </section>

      {/* Account Password Update */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Update password
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Set a new password for signing in to Bizora.
        </p>

        <form onSubmit={handlePasswordSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="account-new-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              New password
            </label>
            <input
              id="account-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setPasswordErrors((prev) => ({...prev, newPassword: ''}));
              }}
              placeholder="••••••••"
              className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {passwordErrors.newPassword && (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                {passwordErrors.newPassword}
              </p>
            )}
            {newPassword.length > 0 && <PasswordStrengthMeter password={newPassword} />}
          </div>

          <div>
            <label
              htmlFor="account-confirm-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Confirm new password
            </label>
            <input
              id="account-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setPasswordErrors((prev) => ({...prev, confirmPassword: ''}));
              }}
              placeholder="••••••••"
              className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {passwordErrors.confirmPassword && (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                {passwordErrors.confirmPassword}
              </p>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {savingPassword && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Update password</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

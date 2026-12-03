import {useEffect, useState, type FormEvent} from 'react';
import {Loader2, RotateCcw, ShieldCheck, Trash2, User as UserIcon} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useToast} from '../contexts/ToastContext';
import {sanitizeAvatarUrl} from '../lib/firebase';
import {validatePhone} from '../lib/validation';

export function ProfilePage() {
  const {user, profile, updateProfile} = useAuth();
  const {addToast} = useToast();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [avatarUrlInput, setAvatarUrlInput] = useState(profile?.avatar_url ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
    setPhone(profile?.phone ?? '');
    setAvatarUrlInput(profile?.avatar_url ?? '');
  }, [profile]);

  const previewAvatarUrl = sanitizeAvatarUrl(avatarUrlInput);

  const handleProfileSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!fullName.trim() || fullName.trim().length < 2) {
      nextErrors.fullName = 'Full name must be at least 2 characters.';
    }
    if (fullName.trim().length > 120) {
      nextErrors.fullName = 'Full name must be 120 characters or fewer.';
    }
    const phoneErr = validatePhone(phone);
    if (phoneErr) nextErrors.phone = phoneErr;

    if (avatarUrlInput.trim() && !sanitizeAvatarUrl(avatarUrlInput)) {
      nextErrors.avatarUrl = 'Enter a valid https:// image URL.';
    }

    setProfileErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSavingProfile(true);
    const {error} = await updateProfile({
      full_name: fullName.trim(),
      phone: phone.trim() || null,
      avatar_url: sanitizeAvatarUrl(avatarUrlInput),
    });
    setSavingProfile(false);

    if (error) {
      addToast({type: 'error', title: 'Profile update failed', description: error});
      return;
    }

    addToast({type: 'success', title: 'Owner profile saved'});
  };

  const handleUseGooglePhoto = async () => {
    const googlePhoto = sanitizeAvatarUrl(user?.photoURL);
    if (!googlePhoto) return;
    setAvatarUrlInput(googlePhoto);
    setProfileErrors((prev) => ({...prev, avatarUrl: ''}));
    setSavingProfile(true);
    const {error} = await updateProfile({avatar_url: googlePhoto});
    setSavingProfile(false);
    if (error) {
      addToast({type: 'error', title: 'Could not restore photo', description: error});
    } else {
      addToast({type: 'success', title: 'Restored Google profile photo'});
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarUrlInput('');
    setSavingProfile(true);
    const {error} = await updateProfile({avatar_url: null});
    setSavingProfile(false);
    if (error) {
      addToast({type: 'error', title: 'Failed to remove avatar', description: error});
      return;
    }
    addToast({type: 'success', title: 'Avatar removed'});
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Owner profile
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your personal contact details and profile photo in Bizora.
        </p>
      </div>

      {/* Avatar & Personal Details */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
              {previewAvatarUrl ? (
                <img
                  src={previewAvatarUrl}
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
                Synced from Google or customized with a valid HTTPS image URL.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user?.photoURL && previewAvatarUrl !== user.photoURL && (
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => void handleUseGooglePhoto()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Use Google photo</span>
              </button>
            )}
            {previewAvatarUrl && (
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => void handleRemoveAvatar()}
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
                maxLength={120}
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
                maxLength={32}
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
              htmlFor="profile-avatar-url"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Profile photo URL (optional)
            </label>
            <input
              id="profile-avatar-url"
              type="url"
              maxLength={500}
              value={avatarUrlInput}
              onChange={(e) => {
                setAvatarUrlInput(e.target.value);
                setProfileErrors((prev) => ({...prev, avatarUrl: ''}));
              }}
              placeholder="https://..."
              className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {profileErrors.avatarUrl && (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                {profileErrors.avatarUrl}
              </p>
            )}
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

      {/* Google Account Security Note */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Account authentication
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Your sign-in credentials, password, and two-step verification for Bizora are managed
              directly by your Google Account via Firebase Authentication.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

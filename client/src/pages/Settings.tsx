import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Bell, Camera, Check, KeyRound, Lock, Mail, Save, Shield, Trash2, User as UserIcon } from 'lucide-react';
import { Avatar, Badge, Button, Card, Field, Input, Select, Switch, Textarea } from '../components/ui';
import { authApi, uploadApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES, QUESTION_TIMES } from '../utils/constants';
import { formatDate, getErrorMessage } from '../utils/format';

// ------------------------------------------------------------------ profile form
const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60, 'Name is too long'),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(24, 'Username must be 24 characters or less')
    .regex(/^[a-zA-Z0-9_.]+$/, 'Use only letters, numbers, _ and .'),
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email address'),
  bio: z.string().max(300, 'Bio must be 300 characters or less'),
});
type ProfileValues = z.infer<typeof profileSchema>;

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(72, 'Password is too long'),
    confirmPassword: z.string().min(1, 'Repeat your new password'),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });
type PasswordValues = z.infer<typeof passwordSchema>;

export default function Settings() {
  const { user, setUser } = useAuth();
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [prefsSaving, setPrefsSaving] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: '', username: '', email: '', bio: '' },
  });
  const passwordForm = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' } });

  useEffect(() => {
    if (!user) return;
    profileForm.reset({ name: user.name || '', username: user.username || '', email: user.email || '', bio: user.bio || '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (!user) return null;

  const prefs = user.preferences || {};
  const notifications = prefs.notifications || { gameResults: true, productUpdates: true, assignments: true };
  const defaults = (prefs.defaults as { visibility?: 'PRIVATE' | 'PUBLIC'; timeLimit?: number; language?: string } | undefined) || {};

  const onProfileSubmit = async (values: ProfileValues) => {
    try {
      const res = await authApi.updateProfile({ name: values.name, username: values.username, email: values.email, bio: values.bio || null });
      setUser(res.user);
      profileForm.reset({ name: res.user.name, username: res.user.username, email: res.user.email, bio: res.user.bio || '' });
      toast.success('Profile updated.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const onPasswordSubmit = async (values: PasswordValues) => {
    try {
      await authApi.changePassword(values.currentPassword, values.newPassword);
      passwordForm.reset({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast.success('Password changed successfully.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const savePreferences = async (next: Record<string, unknown>, key: string) => {
    setPrefsSaving(key);
    try {
      const merged = { ...prefs, ...next };
      const res = await authApi.updateProfile({ preferences: merged });
      setUser(res.user);
      toast.success('Preferences saved.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPrefsSaving(null);
    }
  };

  const toggleNotification = (key: 'gameResults' | 'productUpdates' | 'assignments', value: boolean) => {
    void savePreferences({ notifications: { ...notifications, [key]: value } }, `notif-${key}`);
  };

  const saveDefaults = (patch: { visibility?: 'PRIVATE' | 'PUBLIC'; timeLimit?: number; language?: string }, key: string) => {
    void savePreferences({ defaults: { ...defaults, ...patch } }, key);
  };

  const handleAvatarFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|gif|webp|svg\+xml)$/.test(file.type)) {
      toast.error('Use a PNG, JPG, GIF, WEBP or SVG image.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('That image is larger than 8 MB.');
      return;
    }
    setAvatarUploading(true);
    try {
      const { url } = await uploadApi.image(file);
      const res = await authApi.updateProfile({ avatarUrl: url });
      setUser(res.user);
      toast.success('Profile picture updated.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setAvatarUploading(false);
    }
  };

  const removeAvatar = async () => {
    try {
      const res = await authApi.updateProfile({ avatarUrl: null });
      setUser(res.user);
      toast.success('Profile picture removed.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const notificationRows: { key: 'gameResults' | 'productUpdates' | 'assignments'; title: string; text: string }[] = [
    { key: 'gameResults', title: 'Game results', text: 'Tell me when a hosted game finishes and its report is ready.' },
    { key: 'assignments', title: 'Assignment updates', text: 'Notify me when participants complete my assignments.' },
    { key: 'productUpdates', title: 'Product updates', text: 'Occasional news about new Quizora features and tips.' },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted">Manage your profile, password, account defaults and notifications.</p>
      </div>

      {/* Profile header */}
      <Card className="overflow-hidden">
        <div className="relative h-24 bg-gradient-to-r from-primary-700 via-primary to-secondary">
          <div className="bg-dots absolute inset-0 opacity-25" />
        </div>
        <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:justify-between sm:px-6">
          <div className="-mt-10 flex items-end gap-4">
            <div className="relative">
              <Avatar avatar={user.avatarUrl} name={user.name} size="xl" className="bg-white text-3xl shadow-card ring-4 ring-white" />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={avatarUploading}
                className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-white shadow-soft transition hover:bg-primary-600 disabled:opacity-60"
                aria-label="Upload profile picture"
                title="Upload profile picture"
              >
                <Camera className="h-4 w-4" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  void handleAvatarFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            <div className="pb-1">
              <h2 className="text-lg font-extrabold">{user.name}</h2>
              <p className="text-sm text-muted">@{user.username}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="primary"><Shield className="h-3 w-3" /> {user.role === 'ADMIN' ? 'Admin' : 'Member'}</Badge>
            <span className="text-xs text-muted">Joined {formatDate(user.createdAt)}</span>
            {user.avatarUrl && (
              <Button variant="ghost" size="sm" className="text-danger hover:bg-red-50 hover:text-danger" onClick={removeAvatar}>
                <Trash2 className="h-3.5 w-3.5" /> Remove photo
              </Button>
            )}
          </div>
        </div>
        <p className="border-t border-primary-100/70 bg-canvas/50 px-6 py-3 text-xs text-muted">
          {avatarUploading ? 'Uploading your picture...' : 'Click the camera button to upload a profile picture (PNG, JPG, GIF, WEBP or SVG, up to 8 MB).'}
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile information */}
        <Card className="p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-extrabold"><UserIcon className="h-5 w-5 text-primary" /> Profile information</h2>
          <form onSubmit={profileForm.handleSubmit(onProfileSubmit)} className="mt-5 space-y-4" noValidate>
            <Field label="Full name" htmlFor="s-name" error={profileForm.formState.errors.name?.message}>
              <Input id="s-name" autoComplete="name" {...profileForm.register('name')} />
            </Field>
            <Field label="Username" htmlFor="s-username" error={profileForm.formState.errors.username?.message} hint="Letters, numbers, dots and underscores.">
              <Input id="s-username" autoComplete="username" {...profileForm.register('username')} />
            </Field>
            <Field label="Email" htmlFor="s-email" error={profileForm.formState.errors.email?.message}>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input id="s-email" type="email" autoComplete="email" className="pl-10" {...profileForm.register('email')} />
              </div>
            </Field>
            <Field label="Bio" htmlFor="s-bio" error={profileForm.formState.errors.bio?.message} hint="A short line about you. Shown to nobody but you for now.">
              <Textarea id="s-bio" rows={3} placeholder="e.g. Science teacher who loves game-based learning." {...profileForm.register('bio')} />
            </Field>
            <Button type="submit" loading={profileForm.formState.isSubmitting}>
              <Save className="h-4 w-4" /> Save profile
            </Button>
          </form>
        </Card>

        <div className="space-y-6">
          {/* Change password */}
          <Card className="p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-extrabold"><KeyRound className="h-5 w-5 text-primary" /> Change password</h2>
            <form onSubmit={passwordForm.handleSubmit(onPasswordSubmit)} className="mt-5 space-y-4" noValidate>
              <Field label="Current password" htmlFor="s-current" error={passwordForm.formState.errors.currentPassword?.message}>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <Input id="s-current" type="password" autoComplete="current-password" className="pl-10" {...passwordForm.register('currentPassword')} />
                </div>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="New password" htmlFor="s-new" error={passwordForm.formState.errors.newPassword?.message}>
                  <Input id="s-new" type="password" autoComplete="new-password" placeholder="At least 8 characters" {...passwordForm.register('newPassword')} />
                </Field>
                <Field label="Confirm new password" htmlFor="s-confirm" error={passwordForm.formState.errors.confirmPassword?.message}>
                  <Input id="s-confirm" type="password" autoComplete="new-password" {...passwordForm.register('confirmPassword')} />
                </Field>
              </div>
              <Button type="submit" variant="secondary" loading={passwordForm.formState.isSubmitting}>
                <KeyRound className="h-4 w-4" /> Update password
              </Button>
            </form>
          </Card>

          {/* Account defaults */}
          <Card className="p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-extrabold"><UserIcon className="h-5 w-5 text-primary" /> Account preferences</h2>
            <p className="mt-1 text-xs text-muted">Defaults applied when you create a new quiz.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Default visibility" htmlFor="s-vis">
                <Select id="s-vis" value={defaults.visibility || 'PRIVATE'} onChange={(e) => saveDefaults({ visibility: e.target.value as 'PRIVATE' | 'PUBLIC' }, 'def-vis')} disabled={prefsSaving === 'def-vis'}>
                  <option value="PRIVATE">Private</option>
                  <option value="PUBLIC">Public</option>
                </Select>
              </Field>
              <Field label="Default question time" htmlFor="s-time">
                <Select id="s-time" value={defaults.timeLimit || 20} onChange={(e) => saveDefaults({ timeLimit: Number(e.target.value) }, 'def-time')} disabled={prefsSaving === 'def-time'}>
                  {QUESTION_TIMES.map((t) => (
                    <option key={t} value={t}>{t} seconds</option>
                  ))}
                </Select>
              </Field>
              <Field label="Language" htmlFor="s-lang" className="sm:col-span-2">
                <Select id="s-lang" value={defaults.language || 'en'} onChange={(e) => saveDefaults({ language: e.target.value }, 'def-lang')} disabled={prefsSaving === 'def-lang'}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </Select>
              </Field>
            </div>
            {prefsSaving?.startsWith('def-') && <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-primary"><Check className="h-3.5 w-3.5" /> Saving...</p>}
          </Card>
        </div>
      </div>

      {/* Notifications */}
      <Card className="p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-extrabold"><Bell className="h-5 w-5 text-primary" /> Notification preferences</h2>
        <p className="mt-1 text-xs text-muted">Choose what you want to hear about. Preferences are saved to your account.</p>
        <div className="mt-4 divide-y divide-primary-100/70">
          {notificationRows.map((row) => (
            <div key={row.key} className="flex items-center justify-between gap-4 py-4">
              <div>
                <p className="text-sm font-bold">{row.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">{row.text}</p>
              </div>
              <div className="flex items-center gap-2">
                {prefsSaving === `notif-${row.key}` && <span className="text-[11px] font-semibold text-primary">Saving...</span>}
                <Switch checked={!!notifications[row.key]} onChange={(v) => toggleNotification(row.key, v)} label={row.title} disabled={prefsSaving === `notif-${row.key}`} />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 rounded-2xl bg-canvas px-4 py-3 text-xs leading-relaxed text-muted">
          <strong className="font-bold text-ink">Note:</strong> this demo build does not send email or push notifications. Your choices are saved and are ready for a future notification service.
        </p>
      </Card>
    </div>
  );
}

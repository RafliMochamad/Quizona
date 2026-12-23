import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { Button, Field, Input } from '../components/ui';
import { authApi } from '../services/api';
import { getErrorMessage } from '../utils/format';

const schema = z.object({ email: z.string().min(1, 'Enter your email').email('Enter a valid email address') });
type FormValues = z.infer<typeof schema>;

export default function ForgotPassword() {
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      const res = await authApi.forgotPassword(values.email);
      setSent(res.message);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  if (sent) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-success/10 text-success">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <h1 className="mt-5 text-2xl font-extrabold">Check your inbox</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{sent}</p>
        <div className="mt-6 rounded-2xl bg-canvas p-4 text-left text-xs leading-relaxed text-muted">
          <strong className="font-bold text-ink">Demo note:</strong> email delivery is not configured in this build. If the account exists, the reset request is written to the server log.
        </div>
        <Link to="/login">
          <Button variant="secondary" className="mt-6 w-full">
            <ArrowLeft className="h-4 w-4" /> Back to log in
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-3xl font-extrabold">Forgot your password?</h1>
      <p className="mt-2 text-sm text-muted">Enter the email for your account and we will send reset instructions.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-5" noValidate>
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" {...register('email')} />
        </Field>
        {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-danger">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          <Mail className="h-4 w-4" /> Send reset instructions
        </Button>
      </form>

      <p className="mt-8 text-center text-sm text-muted">
        Remembered it?{' '}
        <Link to="/login" className="font-bold text-primary hover:underline">
          Back to log in
        </Link>
      </p>
    </div>
  );
}

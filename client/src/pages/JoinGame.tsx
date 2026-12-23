import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Circle, Diamond, Gamepad2, Square, Triangle } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { gameApi } from '../services/api';
import { getErrorMessage } from '../utils/format';

export default function JoinGame() {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  const onChange = (value: string) => {
    setError(null);
    setPin(value.replace(/\D/g, '').slice(0, 6));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length !== 6) {
      setError('Enter the 6-digit game PIN shown on the host screen.');
      inputRef.current?.focus();
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const res = await gameApi.checkPin(pin);
      if (!res.exists) {
        setError(res.message || 'No game found with that PIN. Check the number and try again.');
        return;
      }
      if (res.started) {
        setError('This game has already started. Ask the host for a new PIN.');
        return;
      }
      navigate(`/play/join/${pin}`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setChecking(false);
    }
  };

  const tiles = [
    { bg: 'bg-[#E21B3C]', Icon: Triangle, label: 'Join' },
    { bg: 'bg-[#1368CE]', Icon: Diamond, label: 'the' },
    { bg: 'bg-[#D89E00]', Icon: Circle, label: 'fun' },
    { bg: 'bg-[#26890C]', Icon: Square, label: '!' },
  ];

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-br from-primary-800 via-primary to-secondary">
      <div className="bg-dots absolute inset-0 opacity-25" />
      <div className="pointer-events-none absolute -left-24 top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 bottom-10 h-96 w-96 rounded-full bg-[#D89E00]/25 blur-3xl" />

      <header className="relative flex items-center justify-between px-5 py-5 sm:px-8">
        <Logo light to="/" />
        <Link to="/login" className="rounded-xl px-3.5 py-2 text-sm font-semibold text-white/85 transition hover:bg-white/10 hover:text-white">
          Log in to host
        </Link>
      </header>

      <main className="relative flex flex-1 items-center justify-center px-5 py-8">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="w-full max-w-md">
          <div className="mb-8 text-center text-white">
            <span className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-white/15 backdrop-blur">
              <Gamepad2 className="h-8 w-8" />
            </span>
            <h1 className="mt-5 text-3xl font-extrabold sm:text-4xl">Join a game</h1>
            <p className="mt-2 text-sm text-white/80 sm:text-base">Enter the game PIN from the host screen. No account needed.</p>
          </div>

          <form onSubmit={submit} className="rounded-4xl bg-white p-6 shadow-pop sm:p-8" noValidate>
            <label htmlFor="pin" className="mb-2 block text-center text-sm font-bold text-ink">
              Game PIN
            </label>
            <input
              ref={inputRef}
              id="pin"
              name="pin"
              value={pin}
              onChange={(e) => onChange(e.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              placeholder="000000"
              aria-invalid={!!error}
              aria-describedby={error ? 'pin-error' : undefined}
              className="h-20 w-full rounded-2xl border-2 border-primary-100 bg-canvas text-center text-4xl font-extrabold tracking-[0.35em] text-ink placeholder:text-primary-200/70 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10 sm:text-5xl"
            />
            {error && (
              <p id="pin-error" role="alert" className="mt-3 rounded-2xl bg-red-50 px-4 py-2.5 text-center text-sm font-semibold text-danger">
                {error}
              </p>
            )}
            <Button type="submit" size="lg" className="mt-5 h-14 w-full text-base" loading={checking} disabled={pin.length !== 6}>
              Join game <ArrowRight className="h-5 w-5" />
            </Button>
            <div className="mt-6 grid grid-cols-4 gap-2">
              {tiles.map(({ bg, Icon, label }, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 + i * 0.07 }}
                  className={`flex flex-col items-center justify-center gap-1 rounded-2xl ${bg} py-3 text-white`}
                >
                  <Icon className="h-5 w-5" fill="currentColor" />
                  <span className="text-[11px] font-bold">{label}</span>
                </motion.div>
              ))}
            </div>
          </form>

          <p className="mt-6 text-center text-sm text-white/75">
            Want to host your own quiz?{' '}
            <Link to="/register" className="font-bold text-white underline underline-offset-2 hover:text-[#F5C542]">
              Create a free account
            </Link>
          </p>
        </motion.div>
      </main>
    </div>
  );
}

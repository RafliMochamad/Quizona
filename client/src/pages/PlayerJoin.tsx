import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import type { Socket } from 'socket.io-client';
import { ArrowLeft, ArrowRight, Loader2, Users, WifiOff } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button, Spinner } from '../components/ui';
import { createSocket } from '../services/socket';
import { gameApi } from '../services/api';
import { AVATARS } from '../utils/constants';
import { getErrorMessage } from '../utils/format';

interface PinInfo {
  exists: boolean;
  message?: string;
  status?: string;
  quizTitle?: string;
  playerCount?: number;
  started?: boolean;
}

export default function PlayerJoin() {
  const { pin = '' } = useParams();
  const navigate = useNavigate();
  const [info, setInfo] = useState<PinInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nickname, setNickname] = useState('');
  const [avatar, setAvatar] = useState(() => AVATARS[Math.floor(Math.random() * AVATARS.length)]!.key);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    let cancelled = false;
    gameApi
      .checkPin(pin)
      .then((res) => {
        if (!cancelled) setInfo(res);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(getErrorMessage(err));
      });
    return () => {
      cancelled = true;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [pin]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = nickname.trim().replace(/\s+/g, ' ');
    if (!name) {
      setError('Enter a nickname first.');
      return;
    }
    if (name.length > 20) {
      setError('Nickname must be 20 characters or less.');
      return;
    }
    if (!/^[\w .-]+$/.test(name)) {
      setError('Use only letters, numbers, spaces, dots, underscores and dashes.');
      return;
    }
    setError(null);
    setJoining(true);

    if (!socketRef.current) {
      const socket = createSocket();
      socketRef.current = socket;
      socket.on('player:joined', (payload: { sessionId: string; playerId: string; pin: string; nickname: string; avatar: string }) => {
        // Only react to our own join confirmation (the room broadcast has no sessionId).
        if (!payload?.sessionId) return;
        const identity = { sessionId: payload.sessionId, playerId: payload.playerId, pin: payload.pin || pin, nickname: payload.nickname, avatar: payload.avatar };
        try {
          sessionStorage.setItem(`quizora_player_${payload.sessionId}`, JSON.stringify(identity));
          sessionStorage.setItem('quizora_last_player', JSON.stringify(identity));
        } catch {
          /* storage unavailable */
        }
        socket.disconnect();
        socketRef.current = null;
        navigate(`/play/${payload.sessionId}`, { replace: true, state: { identity } });
      });
      socket.on('game:error', (payload: { message?: string }) => {
        setJoining(false);
        setError(payload?.message || 'Could not join the game.');
      });
      socket.on('connect_error', () => {
        setJoining(false);
        setError('Cannot reach the game server. Check your connection and try again.');
      });
    }
    socketRef.current.emit('player:join', { pin, nickname: name, avatar });
  };

  const shell = (children: React.ReactNode) => (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-br from-primary-800 via-primary to-secondary">
      <div className="bg-dots absolute inset-0 opacity-25" />
      <div className="pointer-events-none absolute -left-24 top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 bottom-10 h-96 w-96 rounded-full bg-[#D89E00]/25 blur-3xl" />
      <header className="relative flex items-center justify-between px-5 py-5 sm:px-8">
        <Logo light to="/" />
        <Link to="/join" className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-white/85 transition hover:bg-white/10 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Change PIN
        </Link>
      </header>
      <main className="relative flex flex-1 items-center justify-center px-5 py-8">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="w-full max-w-md">
          {children}
        </motion.div>
      </main>
    </div>
  );

  if (loadError) {
    return shell(
      <div className="rounded-4xl bg-white p-8 text-center shadow-pop">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-red-50 text-danger">
          <WifiOff className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-xl font-extrabold">Cannot check this PIN</h1>
        <p className="mt-2 text-sm text-muted">{loadError}</p>
        <Link to="/join">
          <Button className="mt-6 w-full">Try another PIN</Button>
        </Link>
      </div>,
    );
  }

  if (!info) {
    return shell(
      <div className="flex flex-col items-center gap-3 text-white">
        <Loader2 className="h-8 w-8 animate-spin" />
        <p className="text-sm font-semibold">Checking game PIN {pin}...</p>
      </div>,
    );
  }

  if (!info.exists || info.started) {
    return shell(
      <div className="rounded-4xl bg-white p-8 text-center shadow-pop">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-amber-50 text-[#9a7200]">
          <Users className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-xl font-extrabold">{info.started ? 'This game has already started' : 'Game not found'}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {info.started ? 'Ask the host for a new game PIN or wait for the next round.' : info.message || 'No game found with that PIN. Check the number and try again.'}
        </p>
        <Link to="/join">
          <Button className="mt-6 w-full">Try another PIN</Button>
        </Link>
      </div>,
    );
  }

  return shell(
    <>
      <div className="mb-6 text-center text-white">
        <p className="text-xs font-bold uppercase tracking-widest text-white/70">Game PIN</p>
        <p className="text-4xl font-extrabold tracking-[0.25em]">{pin}</p>
        {info.quizTitle && (
          <p className="mt-2 text-sm text-white/80">
            {info.quizTitle} · {info.playerCount || 0} {(info.playerCount || 0) === 1 ? 'player' : 'players'} waiting
          </p>
        )}
      </div>

      <form onSubmit={submit} className="rounded-4xl bg-white p-6 shadow-pop sm:p-8" noValidate>
        <label htmlFor="nickname" className="mb-2 block text-sm font-bold text-ink">
          Choose a nickname
        </label>
        <input
          id="nickname"
          value={nickname}
          onChange={(e) => {
            setNickname(e.target.value);
            setError(null);
          }}
          maxLength={20}
          autoFocus
          autoComplete="off"
          placeholder="e.g. SpeedyFox"
          aria-invalid={!!error}
          className="h-14 w-full rounded-2xl border-2 border-primary-100 bg-canvas px-4 text-center text-lg font-bold text-ink placeholder:font-medium placeholder:text-muted/60 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10"
        />

        <p className="mb-2 mt-5 text-sm font-bold text-ink">Pick an avatar</p>
        <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Avatar">
          {AVATARS.map((a) => (
            <button
              key={a.key}
              type="button"
              role="radio"
              aria-checked={avatar === a.key}
              aria-label={a.label}
              title={a.label}
              onClick={() => setAvatar(a.key)}
              className={`flex aspect-square items-center justify-center rounded-2xl text-2xl transition ${
                avatar === a.key ? 'bg-primary-50 ring-2 ring-primary scale-105' : 'bg-canvas hover:bg-primary-50/70'
              }`}
            >
              <span aria-hidden>{a.emoji}</span>
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-4 py-2.5 text-center text-sm font-semibold text-danger">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" className="mt-5 h-14 w-full text-base" loading={joining} disabled={!nickname.trim()}>
          {joining ? 'Joining...' : 'Join game'} {!joining && <ArrowRight className="h-5 w-5" />}
        </Button>
        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
          {joining ? <Spinner className="h-3.5 w-3.5" /> : null}
          You will enter the lobby as soon as you join.
        </p>
      </form>
    </>,
  );
}

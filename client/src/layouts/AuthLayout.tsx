import { Link, Outlet } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, Sparkles } from 'lucide-react';
import { Logo } from '../components/Logo';

const points = ['Live multiplayer games with real-time leaderboards', '8 question types, from polls to puzzles', 'Reports and CSV export for every session', 'Self-paced assignments with a single link'];

export function AuthLayout() {
  return (
    <div className="flex min-h-screen bg-white">
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-gradient-to-br from-primary-700 via-primary to-secondary p-10 text-white lg:flex xl:p-14">
        <div className="bg-dots absolute inset-0 opacity-30" />
        <div className="absolute -right-24 top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-24 -left-16 h-80 w-80 rounded-full bg-[#D89E00]/25 blur-3xl" />
        <div className="relative">
          <Logo light />
        </div>
        <div className="relative">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider">
              <Sparkles className="h-3.5 w-3.5" /> Playful learning starts here
            </span>
            <h1 className="mt-5 max-w-md text-4xl font-extrabold leading-[1.1] xl:text-5xl">Make every lesson a game everyone wants to play.</h1>
            <ul className="mt-8 space-y-3.5">
              {points.map((p, i) => (
                <motion.li
                  key={p}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.15 + i * 0.08 }}
                  className="flex items-start gap-3 text-sm font-medium text-white/90"
                >
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#9BE37F]" /> {p}
                </motion.li>
              ))}
            </ul>
          </motion.div>
        </div>
        <div className="relative rounded-3xl bg-white/10 p-5 backdrop-blur-sm">
          <p className="text-sm leading-relaxed text-white/90">"I hosted my first review game in ten minutes. My students asked for another one the same day."</p>
          <p className="mt-3 text-xs font-bold uppercase tracking-wider text-white/60">Maya Chen · STEM teacher</p>
        </div>
      </aside>

      <main className="flex flex-1 flex-col">
        <div className="flex items-center justify-between p-5 lg:hidden">
          <Logo />
          <Link to="/" className="text-sm font-semibold text-primary hover:underline">
            Back to home
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8">
          <div className="w-full max-w-md">
            <Outlet />
          </div>
        </div>
        <p className="pb-6 text-center text-xs text-muted lg:hidden">© {new Date().getFullYear()} Quizora</p>
      </main>
    </div>
  );
}

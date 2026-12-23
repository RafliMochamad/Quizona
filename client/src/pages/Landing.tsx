import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Check,
  Circle,
  Clock,
  Diamond,
  Gamepad2,
  LayoutGrid,
  PlayCircle,
  Smartphone,
  Sparkles,
  Square,
  Timer,
  TrendingUp,
  Trophy,
  Triangle,
  Users,
  Zap,
} from 'lucide-react';
import { Button } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';

const features = [
  {
    icon: LayoutGrid,
    title: 'Create Interactive Quizzes',
    text: 'Mix multiple choice, true or false, polls, puzzles, short answers, word clouds and slides in one beautiful editor.',
    color: 'bg-primary-50 text-primary',
  },
  {
    icon: Gamepad2,
    title: 'Host Live Games',
    text: 'Share a six-digit PIN or QR code. Players join from any device in seconds, with no account needed.',
    color: 'bg-[#FDECEF] text-danger',
  },
  {
    icon: TrendingUp,
    title: 'Real-Time Leaderboards',
    text: 'Scores update the moment answers arrive. Fast correct answers earn more points, and ranks animate live.',
    color: 'bg-[#EAF6E6] text-success',
  },
  {
    icon: BarChart3,
    title: 'Detailed Performance Reports',
    text: 'See accuracy, response times and answer distribution for every question, then export the data as CSV.',
    color: 'bg-[#E8F2FD] text-info',
  },
  {
    icon: Smartphone,
    title: 'Play Anywhere',
    text: 'A mobile-first player experience built for phones, tablets and laptops. Host on the big screen, play in your hand.',
    color: 'bg-[#FCF5E0] text-[#9a7200]',
  },
];

const steps = [
  { n: '1', title: 'Create your quiz', text: 'Pick a question type, add answers and set the timer and points. Publish it when it is ready.', icon: Sparkles },
  { n: '2', title: 'Share your game PIN', text: 'Start a live session and show the PIN or QR code. Players join instantly from their own device.', icon: Users },
  { n: '3', title: 'Play and compete', text: 'Answer together in real time, watch the leaderboard climb and crown the winner on the podium.', icon: Trophy },
];

const questionTypes = ['Multiple choice', 'True or false', 'Poll', 'Puzzle', 'Short answer', 'Open-ended', 'Word cloud', 'Slide'];

const tiers = [
  { name: 'Free', price: '$0', note: 'For trying things out', features: ['Unlimited quizzes', 'Live games up to 50 players', '8 question types', 'Basic reports'], cta: 'Start free', highlight: false },
  { name: 'Pro', price: '$9', suffix: '/month', note: 'For busy teachers and hosts', features: ['Everything in Free', 'Live games up to 200 players', 'Self-paced assignments', 'CSV export and full analytics', 'Priority image uploads'], cta: 'Create an account', highlight: true },
  { name: 'School', price: 'Custom', note: 'For teams and institutions', features: ['Everything in Pro', 'Central billing', 'Onboarding support', 'Shared quiz collections'], cta: 'Contact us', highlight: false },
];

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function HeroPreview() {
  const [selected, setSelected] = useState(1);
  const [seconds, setSeconds] = useState(14);

  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => (s <= 1 ? 20 : s - 1)), 1000);
    return () => clearInterval(t);
  }, []);

  const answers = [
    { label: 'Venus', bg: 'bg-[#E21B3C]', Icon: Triangle },
    { label: 'Mars', bg: 'bg-[#1368CE]', Icon: Diamond },
    { label: 'Jupiter', bg: 'bg-[#D89E00]', Icon: Circle },
    { label: 'Mercury', bg: 'bg-[#26890C]', Icon: Square },
  ];

  return (
    <div className="relative mx-auto w-full max-w-[560px]">
      {/* Floating chips */}
      <motion.div
        className="absolute -left-4 top-8 z-20 hidden items-center gap-2 rounded-2xl bg-white px-4 py-3 shadow-card sm:flex"
        animate={{ y: [0, -10, 0] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-success/10 text-success">
          <Zap className="h-5 w-5" />
        </span>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Score</p>
          <p className="text-sm font-extrabold">+940 pts</p>
        </div>
      </motion.div>

      <motion.div
        className="absolute -right-3 bottom-16 z-20 hidden w-[190px] rounded-2xl bg-white p-3.5 shadow-card sm:block"
        animate={{ y: [0, 12, 0] }}
        transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
      >
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">Leaderboard</p>
        {[
          { rank: 1, name: 'Ava', score: 2840, emoji: '🦊', bg: 'bg-[#FCF5E0]' },
          { rank: 2, name: 'Leo', score: 2610, emoji: '🐼', bg: 'bg-[#E8F2FD]' },
          { rank: 3, name: 'Mia', score: 2395, emoji: '🦉', bg: 'bg-[#EAF6E6]' },
        ].map((p) => (
          <div key={p.rank} className="mb-1.5 flex items-center gap-2 rounded-xl px-2 py-1.5 last:mb-0" style={{ backgroundColor: undefined }}>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-canvas text-base">{p.emoji}</span>
            <span className="flex-1 text-xs font-bold">{p.name}</span>
            <span className="text-xs font-extrabold text-primary">{p.score}</span>
          </div>
        ))}
      </motion.div>

      {/* Main preview card */}
      <div className="relative rounded-[2rem] bg-gradient-to-br from-primary-700 via-primary to-secondary p-3 shadow-pop sm:p-4">
        <div className="bg-dots absolute inset-0 rounded-[2rem] opacity-25" />
        <div className="relative rounded-[1.5rem] bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary text-base">🚀</span>
              <div>
                <p className="text-xs font-bold text-ink">Space Explorers</p>
                <p className="text-[11px] text-muted">Question 3 of 6</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1 rounded-full bg-primary-50 px-2.5 py-1 text-[11px] font-bold text-primary sm:inline-flex">
                <Users className="h-3.5 w-3.5" /> 24 players
              </span>
              <span className="flex h-11 w-11 items-center justify-center rounded-full border-4 border-primary-100 text-sm font-extrabold text-primary">{seconds}</span>
            </div>
          </div>

          <div className="mt-5 rounded-2xl bg-canvas p-4 text-center sm:p-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">Multiple choice · 1000 pts</p>
            <h3 className="mt-2 text-lg font-extrabold leading-snug sm:text-xl">Which planet is known as the Red Planet?</h3>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            {answers.map(({ label, bg, Icon }, i) => (
              <button
                key={label}
                type="button"
                onClick={() => setSelected(i)}
                className={`flex items-center gap-3 rounded-2xl ${bg} px-4 py-4 text-left text-white shadow-soft transition-transform hover:-translate-y-0.5 active:scale-[0.98] ${
                  selected === i ? 'ring-4 ring-white outline outline-4 outline-ink/70' : ''
                }`}
              >
                <Icon className="h-5 w-5 shrink-0 opacity-90" fill="currentColor" />
                <span className="text-sm font-bold sm:text-base">{label}</span>
              </button>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between text-[11px] font-medium text-muted">
            <span className="inline-flex items-center gap-1">
              <Timer className="h-3.5 w-3.5" /> Faster answers earn more
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 font-bold text-success">
              <Check className="h-3 w-3" /> Answer locked in
            </span>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-2xl bg-ink px-4 py-2.5 text-xs font-bold text-white shadow-card">
        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#D89E00] text-ink">
          <PlayCircle className="h-3.5 w-3.5" />
        </span>
        Game PIN <span className="tracking-[0.2em] text-[#F5C542]">482 913</span>
      </div>
    </div>
  );
}

export default function Landing() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  // Support links such as /#features when arriving from another page.
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.slice(1);
      const t = setTimeout(() => scrollToId(id), 80);
      return () => clearTimeout(t);
    }
  }, [location.hash, location.key]);

  return (
    <div className="overflow-hidden">
      {/* ---------------------------------------------------------------- Hero */}
      <section className="relative">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
        <div className="pointer-events-none absolute -left-32 top-10 h-80 w-80 rounded-full bg-primary-100/70 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 top-40 h-96 w-96 rounded-full bg-[#F5C542]/25 blur-3xl" />

        <div className="container-page relative grid items-center gap-14 pb-24 pt-12 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-16">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 rounded-full border border-primary-100 bg-white px-3.5 py-1.5 text-xs font-bold text-primary shadow-soft">
              <Sparkles className="h-3.5 w-3.5" /> Live quizzes, assignments and reports in one place
            </span>
            <h1 className="text-balance mt-6 text-4xl font-extrabold leading-[1.08] text-ink sm:text-5xl xl:text-6xl">
              Make Learning More Fun, <span className="bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent">One Quiz at a Time.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              Create interactive quizzes, challenge your friends, and make every learning experience unforgettable.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="h-14 px-8 text-base shadow-pop" onClick={() => navigate(user ? '/create' : '/register')}>
                Create a Quiz <ArrowRight className="h-5 w-5" />
              </Button>
              <Button size="lg" variant="outline" className="h-14 border-2 border-primary-200 px-8 text-base" onClick={() => navigate('/join')}>
                <Gamepad2 className="h-5 w-5 text-primary" /> Join a Game
              </Button>
            </div>
            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 text-sm text-muted">
              <span className="inline-flex items-center gap-2 font-semibold text-ink">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-success/10 text-success"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
                Free to start
              </span>
              <span className="inline-flex items-center gap-2"><Users className="h-4 w-4 text-primary" /> Up to 200 players per game</span>
              <span className="inline-flex items-center gap-2"><Clock className="h-4 w-4 text-primary" /> Live in under a minute</span>
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, scale: 0.94, y: 24 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15 }}>
            <HeroPreview />
          </motion.div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- Question types strip */}
      <section className="border-y border-primary-100/70 bg-white/70">
        <div className="container-page flex flex-wrap items-center justify-center gap-x-3 gap-y-2 py-5">
          <span className="mr-1 text-xs font-bold uppercase tracking-wider text-muted">8 question types:</span>
          {questionTypes.map((t) => (
            <span key={t} className="rounded-full bg-canvas px-3 py-1.5 text-xs font-semibold text-ink/80">
              {t}
            </span>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------------------- Features */}
      <section id="features" className="scroll-mt-24 py-20 sm:py-24">
        <div className="container-page">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-extrabold uppercase tracking-widest text-primary">Features</span>
            <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">Everything you need to make learning stick</h2>
            <p className="mt-4 text-base leading-relaxed text-muted">From the first question to the final report, Quizora keeps creators and players in sync.</p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, text, color }, i) => (
              <motion.div
                key={title}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-60px' }}
                transition={{ duration: 0.4, delay: i * 0.06 }}
                className={`group rounded-3xl border border-primary-100/70 bg-white p-6 shadow-soft transition hover:-translate-y-1 hover:shadow-card ${
                  i === 0 ? 'lg:col-span-1' : ''
                } ${i === 4 ? 'sm:col-span-2 lg:col-span-1' : ''}`}
              >
                <span className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl ${color}`}>
                  <Icon className="h-6 w-6" />
                </span>
                <h3 className="mt-5 text-lg font-extrabold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
              </motion.div>
            ))}
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary-700 via-primary to-secondary p-6 text-white shadow-card">
              <div className="bg-dots absolute inset-0 opacity-25" />
              <div className="relative">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
                  <Trophy className="h-6 w-6" />
                </span>
                <h3 className="mt-5 text-lg font-extrabold">Ready when you are</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/85">Create a quiz, host a game, or explore public quizzes from the community.</p>
                <button type="button" onClick={() => navigate('/discover')} className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-bold text-primary transition hover:bg-primary-50">
                  Explore quizzes <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- How it works */}
      <section id="how" className="scroll-mt-24 bg-white py-20 sm:py-24">
        <div className="container-page">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-extrabold uppercase tracking-widest text-primary">How it works</span>
            <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">Three steps from idea to podium</h2>
          </div>
          <div className="relative mt-14 grid gap-6 md:grid-cols-3">
            <div className="absolute left-[16%] right-[16%] top-8 hidden border-t-2 border-dashed border-primary-200 md:block" />
            {steps.map(({ n, title, text, icon: Icon }, i) => (
              <motion.div
                key={n}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: i * 0.1 }}
                className="relative text-center"
              >
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-primary to-secondary text-white shadow-card ring-8 ring-white">
                  <Icon className="h-7 w-7" />
                </div>
                <span className="mt-5 inline-block rounded-full bg-primary-50 px-3 py-1 text-xs font-extrabold text-primary">Step {n}</span>
                <h3 className="mt-3 text-xl font-extrabold">{title}</h3>
                <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-muted">{text}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- Pricing */}
      <section id="pricing" className="scroll-mt-24 py-20 sm:py-24">
        <div className="container-page">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-extrabold uppercase tracking-widest text-primary">Pricing</span>
            <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">Simple plans for every classroom</h2>
            <p className="mt-4 text-base leading-relaxed text-muted">Start free. Upgrade when you need bigger games, assignments and deeper reports.</p>
          </div>
          <div className="mx-auto mt-12 grid max-w-5xl gap-5 lg:grid-cols-3">
            {tiers.map((tier) => (
              <div
                key={tier.name}
                className={`relative flex flex-col rounded-3xl p-7 shadow-soft ${
                  tier.highlight ? 'bg-gradient-to-br from-primary-700 via-primary to-secondary text-white shadow-pop lg:-translate-y-3' : 'border border-primary-100/70 bg-white'
                }`}
              >
                {tier.highlight && (
                  <span className="absolute right-6 top-6 rounded-full bg-[#F5C542] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-ink">Most popular</span>
                )}
                <p className={`text-sm font-extrabold uppercase tracking-wider ${tier.highlight ? 'text-white/75' : 'text-primary'}`}>{tier.name}</p>
                <p className="mt-3 flex items-baseline gap-1">
                  <span className="text-4xl font-extrabold">{tier.price}</span>
                  {tier.suffix && <span className={`text-sm font-semibold ${tier.highlight ? 'text-white/75' : 'text-muted'}`}>{tier.suffix}</span>}
                </p>
                <p className={`mt-1 text-sm ${tier.highlight ? 'text-white/80' : 'text-muted'}`}>{tier.note}</p>
                <ul className="mt-6 flex-1 space-y-3 text-sm">
                  {tier.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <Check className={`mt-0.5 h-4 w-4 shrink-0 ${tier.highlight ? 'text-[#9BE37F]' : 'text-success'}`} strokeWidth={3} />
                      <span className={tier.highlight ? 'text-white/90' : 'text-ink/85'}>{f}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-7 w-full"
                  variant={tier.highlight ? 'secondary' : 'outline'}
                  onClick={() => {
                    if (tier.name === 'School') window.location.href = 'mailto:sales@quizora.app?subject=Quizora%20School%20plan';
                    else navigate('/register');
                  }}
                >
                  {tier.cta}
                </Button>
              </div>
            ))}
          </div>
          <p className="mt-6 text-center text-xs text-muted">Plans shown for reference. No payment is collected in this demo build.</p>
        </div>
      </section>

      {/* ---------------------------------------------------------------- Final CTA */}
      <section className="pb-4">
        <div className="container-page">
          <div className="relative overflow-hidden rounded-4xl bg-gradient-to-br from-primary-700 via-primary to-secondary px-6 py-14 text-center text-white shadow-pop sm:px-12">
            <div className="bg-dots absolute inset-0 opacity-25" />
            <div className="absolute -left-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
            <div className="absolute -bottom-20 -right-10 h-64 w-64 rounded-full bg-[#D89E00]/25 blur-3xl" />
            <div className="relative mx-auto max-w-2xl">
              <h2 className="text-3xl font-extrabold sm:text-4xl">Ready to make learning more fun?</h2>
              <p className="mt-4 text-base text-white/85">Build your first quiz in minutes, or jump into a live game with a PIN.</p>
              <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                <Button size="lg" variant="secondary" className="h-13 bg-white px-8 text-primary hover:bg-primary-50" onClick={() => navigate(user ? '/create' : '/register')}>
                  Create a Quiz <ArrowRight className="h-5 w-5" />
                </Button>
                <Button size="lg" variant="outline" className="h-13 border-2 border-white/40 bg-transparent px-8 text-white hover:border-white hover:bg-white/10" onClick={() => navigate('/join')}>
                  Join a Game
                </Button>
              </div>
              <p className="mt-6 text-xs text-white/65">
                Already have an account?{' '}
                <Link to="/login" className="font-bold text-white underline underline-offset-2">
                  Log in
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

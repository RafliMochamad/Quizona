import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Instagram, Menu, Twitter, X, Youtube } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { cn } from '../utils/cn';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn('rounded-xl px-3.5 py-2 text-sm font-semibold transition', isActive ? 'bg-primary-50 text-primary' : 'text-ink/80 hover:bg-primary-50 hover:text-primary');

export function PublicLayout() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Scroll to #hash targets on the landing page (Features, Pricing, How it works).
  const goToSection = (hash: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    setOpen(false);
    if (location.pathname !== '/') {
      navigate(`/${hash}`);
      return;
    }
    const el = document.getElementById(hash.slice(1));
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleHashLink = (hash: string) => (e: React.MouseEvent) => goToSection(hash)(e);

  return (
    <div className="flex min-h-screen flex-col">
      <header className={cn('sticky top-0 z-40 transition-all', scrolled ? 'border-b border-primary-100/70 bg-white/85 backdrop-blur-lg' : 'bg-transparent')}>
        <div className="container-page flex h-[72px] items-center justify-between gap-4">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/discover" className={navLinkClass}>
              Discover
            </NavLink>
            <a href="/#features" onClick={handleHashLink('#features')} className="rounded-xl px-3.5 py-2 text-sm font-semibold text-ink/80 transition hover:bg-primary-50 hover:text-primary">
              Features
            </a>
            <a href="/#pricing" onClick={handleHashLink('#pricing')} className="rounded-xl px-3.5 py-2 text-sm font-semibold text-ink/80 transition hover:bg-primary-50 hover:text-primary">
              Pricing
            </a>
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate('/join')}>
                  Join a Game
                </Button>
                <Button size="sm" onClick={() => navigate('/dashboard')}>
                  Dashboard <ArrowRight className="h-4 w-4" />
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>
                  Log in
                </Button>
                <Button size="sm" onClick={() => navigate('/register')}>
                  Sign up
                </Button>
              </>
            )}
          </div>
          <button
            type="button"
            className="rounded-xl p-2 text-ink transition hover:bg-primary-50 md:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle menu"
            aria-expanded={open}
          >
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
        {open && (
          <div className="border-t border-primary-100/70 bg-white/95 backdrop-blur-lg md:hidden">
            <div className="container-page flex flex-col gap-1 py-4">
              <NavLink to="/" end className={navLinkClass} onClick={() => setOpen(false)}>
                Home
              </NavLink>
              <NavLink to="/discover" className={navLinkClass} onClick={() => setOpen(false)}>
                Discover
              </NavLink>
              <a href="/#features" onClick={handleHashLink('#features')} className="rounded-xl px-3.5 py-2 text-sm font-semibold text-ink/80 hover:bg-primary-50">
                Features
              </a>
              <a href="/#pricing" onClick={handleHashLink('#pricing')} className="rounded-xl px-3.5 py-2 text-sm font-semibold text-ink/80 hover:bg-primary-50">
                Pricing
              </a>
              <div className="mt-3 flex flex-col gap-2 border-t border-primary-100/70 pt-4">
                {user ? (
                  <>
                    <Button variant="secondary" onClick={() => navigate('/join')}>
                      Join a Game
                    </Button>
                    <Button onClick={() => navigate('/dashboard')}>Dashboard</Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline" onClick={() => navigate('/login')}>
                      Log in
                    </Button>
                    <Button onClick={() => navigate('/register')}>Sign up</Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer id="about" className="mt-16 bg-ink text-white">
        <div className="container-page grid gap-10 py-14 md:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <Logo light />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/70">
              Quizora helps teachers, teams and friends turn lessons and ideas into playful live quizzes, self-paced assignments and clear reports.
            </p>
            <div className="mt-5 flex items-center gap-2">
              {[
                { icon: Twitter, label: 'Quizora on X', href: 'https://x.com' },
                { icon: Instagram, label: 'Quizora on Instagram', href: 'https://www.instagram.com' },
                { icon: Youtube, label: 'Quizora on YouTube', href: 'https://www.youtube.com' },
              ].map(({ icon: Icon, label, href }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-label={label}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-primary"
                >
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white/50">Product</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-white/80">
              <li><Link to="/discover" className="transition hover:text-white">Discover quizzes</Link></li>
              <li><Link to="/create" className="transition hover:text-white">Create a quiz</Link></li>
              <li><Link to="/join" className="transition hover:text-white">Join a game</Link></li>
              <li><Link to="/register" className="transition hover:text-white">Create an account</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white/50">Learn more</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-white/80">
              <li><a href="/#features" onClick={handleHashLink('#features')} className="transition hover:text-white">Features</a></li>
              <li><a href="/#how" onClick={handleHashLink('#how')} className="transition hover:text-white">How it works</a></li>
              <li><a href="/#pricing" onClick={handleHashLink('#pricing')} className="transition hover:text-white">Pricing</a></li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white/50">Help</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-white/80">
              <li><Link to="/forgot-password" className="transition hover:text-white">Reset your password</Link></li>
              <li><Link to="/assignments" className="transition hover:text-white">Assignments</Link></li>
              <li><a href="mailto:support@quizora.app" className="transition hover:text-white">Contact support</a></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="container-page flex flex-col items-center justify-between gap-2 py-5 text-xs text-white/50 sm:flex-row">
            <p>© {new Date().getFullYear()} Quizora. Built for playful learning.</p>
            <p>An original quiz platform. Not affiliated with any other brand.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Compass,
  FileBarChart2,
  Gamepad2,
  Home,
  Library,
  LogOut,
  Menu,
  PlusCircle,
  Settings as SettingsIcon,
  ClipboardList,
  X,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { Avatar, DropdownMenu } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { cn } from '../utils/cn';

const navItems = [
  { to: '/dashboard', label: 'Home', icon: Home, end: true },
  { to: '/discover', label: 'Discover', icon: Compass },
  { to: '/library', label: 'My Library', icon: Library },
  { to: '/create', label: 'Create Quiz', icon: PlusCircle },
  { to: '/reports', label: 'Reports', icon: FileBarChart2 },
  { to: '/assignments', label: 'Assignments', icon: ClipboardList },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-[72px] items-center justify-between px-5">
        <Logo />
        <button type="button" className="rounded-xl p-2 text-muted hover:bg-canvas lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
          <X className="h-5 w-5" />
        </button>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Dashboard navigation">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition',
                isActive ? 'bg-primary text-white shadow-soft' : 'text-ink/75 hover:bg-primary-50 hover:text-primary',
              )
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="p-3">
        <Link
          to="/join"
          className="mb-3 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-primary to-secondary px-3.5 py-3 text-sm font-bold text-white shadow-soft transition hover:opacity-95"
        >
          <Gamepad2 className="h-5 w-5" /> Join a live game
        </Link>
        {user && (
          <div className="flex items-center gap-3 rounded-2xl border border-primary-100/70 bg-white px-3 py-2.5">
            <Avatar avatar={user.avatarUrl} name={user.name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{user.name}</p>
              <p className="truncate text-xs text-muted">@{user.username}</p>
            </div>
            <button type="button" onClick={handleLogout} className="rounded-xl p-2 text-muted transition hover:bg-red-50 hover:text-danger" aria-label="Log out" title="Log out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] border-r border-primary-100/70 bg-white lg:block">{sidebar}</aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-ink/45 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside
              className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] bg-white shadow-pop"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: 'spring', stiffness: 340, damping: 32 }}
            >
              {sidebar}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="lg:pl-[260px]">
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between gap-3 border-b border-primary-100/70 bg-canvas/85 px-4 backdrop-blur-lg sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button type="button" className="rounded-xl p-2 text-ink transition hover:bg-white lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <Logo compact />
            </div>
            <p className="hidden text-sm text-muted lg:block">
              Welcome back{user ? `, ${user.name.split(' ')[0]}` : ''} 👋
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/join"
              className="hidden h-10 items-center gap-2 rounded-2xl border-2 border-primary-100 bg-white px-4 text-sm font-semibold text-ink transition hover:border-primary-300 hover:text-primary sm:inline-flex"
            >
              <Gamepad2 className="h-4 w-4 text-primary" /> Join game
            </Link>
            {user && (
              <DropdownMenu
                trigger={
                  <button type="button" className="flex items-center gap-2 rounded-2xl p-1 pr-2 transition hover:bg-white" aria-label="Account menu">
                    <Avatar avatar={user.avatarUrl} name={user.name} size="sm" />
                    <span className="hidden text-left sm:block">
                      <span className="block max-w-[140px] truncate text-sm font-bold leading-tight">{user.name}</span>
                      <span className="block text-[11px] font-medium capitalize text-muted">{user.role.toLowerCase()}</span>
                    </span>
                  </button>
                }
                items={[
                  { label: 'Dashboard', icon: <Home />, onClick: () => navigate('/dashboard') },
                  { label: 'Settings', icon: <SettingsIcon />, onClick: () => navigate('/settings') },
                  { label: 'Log out', icon: <LogOut />, danger: true, separatorBefore: true, onClick: handleLogout },
                ]}
              />
            )}
          </div>
        </header>
        <main className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

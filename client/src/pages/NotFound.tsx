import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass, Home } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';

export default function NotFound() {
  const navigate = useNavigate();
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-primary-700 via-primary to-secondary px-5 text-center text-white">
      <div className="bg-dots absolute inset-0 opacity-25" />
      <div className="absolute -left-20 top-20 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
      <div className="absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-[#D89E00]/25 blur-3xl" />
      <div className="relative">
        <Logo light className="mb-10 justify-center" />
        <p className="text-7xl font-extrabold tracking-tight sm:text-8xl">404</p>
        <h1 className="mt-4 text-2xl font-extrabold sm:text-3xl">This page went off on an adventure</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-white/80">
          The page you are looking for does not exist, or it may have moved. Try one of these instead.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button variant="secondary" className="bg-white text-primary hover:bg-primary-50" onClick={() => navigate('/')}>
            <Home className="h-4 w-4" /> Back to home
          </Button>
          <Button variant="outline" className="border-2 border-white/40 bg-transparent text-white hover:border-white hover:bg-white/10" onClick={() => navigate('/discover')}>
            <Compass className="h-4 w-4" /> Discover quizzes
          </Button>
        </div>
        <Link to="/join" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-white/80 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Join a live game
        </Link>
      </div>
    </div>
  );
}

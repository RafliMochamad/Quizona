import { useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthLayout } from './layouts/AuthLayout';
import { DashboardLayout } from './layouts/DashboardLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { PageLoader } from './components/ui';
import { useAuth } from './contexts/AuthContext';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import Dashboard from './pages/Dashboard';
import Library from './pages/Library';
import Discover from './pages/Discover';
import QuizDetail from './pages/QuizDetail';
import QuizEditor from './pages/QuizEditor';
import HostGame from './pages/HostGame';
import JoinGame from './pages/JoinGame';
import PlayerJoin from './pages/PlayerJoin';
import PlayerGame from './pages/PlayerGame';
import Reports from './pages/Reports';
import Assignments from './pages/Assignments';
import AssignQuiz from './pages/AssignQuiz';
import AssignmentPlay from './pages/AssignmentPlay';
import Settings from './pages/Settings';
import NotFound from './pages/NotFound';

function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <PageLoader label="Checking your session..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!window.location.hash) window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        {/* Public site */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Landing />} />
          <Route path="/discover" element={<Discover />} />
          <Route path="/quiz/:id" element={<QuizDetail />} />
        </Route>

        {/* Auth */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
        </Route>

        {/* Participant flows (no account needed) */}
        <Route path="/join" element={<JoinGame />} />
        <Route path="/play/join/:pin" element={<PlayerJoin />} />
        <Route path="/play/:sessionId" element={<PlayerGame />} />
        <Route path="/assignment/:code" element={<AssignmentPlay />} />

        {/* Host full-screen game */}
        <Route element={<ProtectedRoute />}>
          <Route path="/host/:quizId" element={<HostGame />} />
        </Route>

        {/* Creator / host dashboard */}
        <Route element={<ProtectedRoute />}>
          <Route element={<DashboardLayout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/library" element={<Library />} />
            <Route path="/create" element={<QuizEditor key="create" />} />
            <Route path="/quiz/:id/edit" element={<QuizEditor key="edit" />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/reports/:sessionId" element={<Reports />} />
            <Route path="/assignments" element={<Assignments />} />
            <Route path="/assign/:quizId" element={<AssignQuiz />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

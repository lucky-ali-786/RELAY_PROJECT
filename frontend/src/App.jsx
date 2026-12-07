import { ReactLenis } from 'lenis/react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import AuthPage from './pages/AuthPage.jsx';
import DiscoverPage from './pages/DiscoverPage.jsx';
import DraftsPage from './pages/DraftsPage.jsx';
import OutreachPage from './pages/OutreachPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0B0D12] flex items-center justify-center font-mono-data text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
      Loading Relay...
    </div>
  );
}

function ProtectedShell({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <LoadingScreen />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <Layout>{children}</Layout>;
}

function AppRoutes() {
  const { user, loading } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={
          loading ? (
            <LoadingScreen />
          ) : user ? (
            <Navigate to={user.onboardingCompleted ? '/discover' : '/profile'} replace />
          ) : (
            <AuthPage />
          )
        }
      />
      <Route
        path="/discover"
        element={
          <ProtectedShell>
            <DiscoverPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/drafts"
        element={
          <ProtectedShell>
            <DraftsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/outreach"
        element={
          <ProtectedShell>
            <OutreachPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedShell>
            <ProfilePage />
          </ProtectedShell>
        }
      />
      <Route
        path="*"
        element={<Navigate to={user ? '/discover' : '/login'} replace />}
      />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ReactLenis root options={{ lerp: 0.1, duration: 1.0, smoothWheel: true }}>
        <BrowserRouter>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </BrowserRouter>
      </ReactLenis>
    </ThemeProvider>
  );
}

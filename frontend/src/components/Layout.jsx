import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  List,
  Moon,
  SignOut,
  Sun,
  X,
} from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import UserAvatar from './UserAvatar.jsx';

const NAV_ITEMS = [
  { to: '/discover', label: 'Discover' },
  { to: '/drafts', label: 'Drafts' },
  { to: '/outreach', label: 'Outreach' },
  { to: '/profile', label: 'Profile' },
];

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111827] dark:bg-[#0B0D12] dark:text-[#F3F4F6] flex flex-col">
      <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#12151C]/95 backdrop-blur-sm border-b border-[#E2E5EC] dark:border-[#252A36]">
        <div className="max-w-[1260px] h-full mx-auto px-5 sm:px-8 flex items-center justify-between gap-8">
          <NavLink
            to="/discover"
            className="font-display text-[19px] font-bold tracking-[-0.03em] text-[#111827] dark:text-[#F3F4F6] whitespace-nowrap shrink-0"
          >
            Relay
          </NavLink>

          <nav
            aria-label="Workspace navigation"
            className="hidden md:flex items-center gap-7 h-full"
          >
            {NAV_ITEMS.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `h-full inline-flex items-center text-[14px] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-[#1D4ED8] text-[#111827] dark:border-[#3B82F6] dark:text-[#F3F4F6]'
                      : 'border-transparent text-[#4B5563] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-[#F6F7F9] dark:bg-[#1A1E28] text-[#4B5563] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6] hover:border-[#CBD2DF] dark:hover:border-[#363D4E] transition-colors"
            >
              {isDark ? <Sun size={16} weight="regular" /> : <Moon size={16} weight="regular" />}
            </button>

            <NavLink
              to="/profile"
              aria-label={`Open profile for ${user?.name || 'user'}`}
              className="hidden sm:inline-flex items-center gap-2.5 pl-1 pr-2.5 py-1 rounded-full hover:bg-[#F0F2F6] dark:hover:bg-[#1A1E28] transition-colors"
            >
              <UserAvatar src={user?.avatar} name={user?.name} size="sm" />
              <span className="text-[13.5px] font-medium text-[#111827] dark:text-[#F3F4F6] max-w-[130px] truncate">
                {user?.name}
              </span>
            </NavLink>

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-lg text-[#6B7280] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6] hover:bg-[#F0F2F6] dark:hover:bg-[#1A1E28] transition-colors"
            >
              <SignOut size={16} weight="regular" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              className="md:hidden w-9 h-9 inline-flex items-center justify-center rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#1A1E28] text-[#111827] dark:text-[#F3F4F6]"
            >
              <List size={17} weight="regular" />
            </button>
          </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex justify-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[270px] h-full bg-white dark:bg-[#12151C] border-l border-[#E2E5EC] dark:border-[#252A36] p-5 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
            data-lenis-prevent
          >
            <div>
              <div className="flex items-center justify-between mb-6">
                <span className="font-display text-[18px] font-bold tracking-[-0.03em]">
                  Relay
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#4B5563] dark:text-[#9CA3AF] hover:bg-[#F0F2F6] dark:hover:bg-[#1A1E28]"
                >
                  <X size={16} weight="regular" />
                </button>
              </div>

              <nav aria-label="Mobile navigation" className="space-y-1">
                {NAV_ITEMS.map(({ to, label }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center h-10 px-3 rounded-lg text-[14px] font-medium transition-colors ${
                        isActive
                          ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#1E3A8A]/35 dark:text-[#93C5FD]'
                          : 'text-[#4B5563] dark:text-[#9CA3AF] hover:bg-[#F0F2F6] dark:hover:bg-[#1A1E28]'
                      }`
                    }
                  >
                    {label}
                  </NavLink>
                ))}
              </nav>
            </div>

            <div className="pt-4 border-t border-[#E2E5EC] dark:border-[#252A36] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar src={user?.avatar} name={user?.name} size="sm" />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium truncate">{user?.name}</p>
                  <p className="font-mono-data text-[11px] text-[#6B7280] truncate">{user?.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="p-2 rounded-lg text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6]"
              >
                <SignOut size={16} weight="regular" />
              </button>
            </div>
          </aside>
        </div>
      )}

      <main className="flex-1 min-w-0">
        {children}
      </main>
    </div>
  );
}

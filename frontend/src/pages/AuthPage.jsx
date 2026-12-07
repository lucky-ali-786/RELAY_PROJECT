import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Moon, Sun } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';

function GoogleIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export default function AuthPage() {
  const { signInAsDemo, signInWithGoogle, extractApiError } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [demoLoading, setDemoLoading] = useState(false);
  const [googleNotice, setGoogleNotice] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleDemo = async () => {
    setError('');
    setGoogleNotice('');
    setDemoLoading(true);
    try {
      await signInAsDemo();
      navigate('/discover');
    } catch (err) {
      setError(extractApiError(err, 'Could not start demo workspace.'));
    } finally {
      setDemoLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setGoogleNotice('');
    try {
      const result = await signInWithGoogle();
      if (!result.configured) {
        setGoogleNotice(result.message);
      } else if (result.error) {
        setError(result.error);
      }
    } catch (err) {
      setError(extractApiError(err, 'Could not initiate Google sign-in.'));
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111827] dark:bg-[#0B0D12] dark:text-[#F3F4F6] flex flex-col">
      <header className="w-full max-w-[1160px] mx-auto px-6 md:px-8 h-16 flex items-center justify-between">
        <span className="font-display text-[20px] font-bold tracking-[-0.03em] text-[#111827] dark:text-[#F3F4F6]">
          Relay
        </span>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="h-9 px-3 rounded-lg border border-[#E2E5EC] dark:border-[#252A36] bg-white dark:bg-[#12151C] text-[13px] font-medium text-[#4B5563] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6] transition-colors inline-flex items-center gap-2"
        >
          {isDark ? <Sun size={15} weight="regular" /> : <Moon size={15} weight="regular" />}
          <span>{isDark ? 'Light' : 'Dark'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-[1160px] mx-auto px-6 md:px-8 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        <div className="lg:col-span-7 space-y-7">
          <div className="space-y-4">
            <h1
              className="font-display text-[36px] sm:text-[48px] font-semibold leading-[1.08] tracking-[-0.03em] text-[#111827] dark:text-[#F3F4F6] max-w-xl"
              style={{ textWrap: 'balance' }}
            >
              Reach Indian startup founders with notes worth replying to.
            </h1>
            <p className="text-[16px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF] max-w-lg">
              Relay aligns your background, projects, and skills with active Indian startup
              founders—helping you write concise, fact-grounded outreach in minutes.
            </p>
          </div>

          <div className="pt-6 border-t border-[#E2E5EC] dark:border-[#252A36] grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-xl">
            <div>
              <p className="text-[14px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Smart matching
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
                Ranks founders by alma mater, domain focus, city hub, and open roles.
              </p>
            </div>
            <div>
              <p className="text-[14px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Fact-grounded drafts
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
                Every email cites only verified facts from your profile and company data.
              </p>
            </div>
            <div>
              <p className="text-[14px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Polite follow-ups
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
                Short 2-sentence bumps that cancel automatically once a founder replies.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-[#12151C] border border-[#E2E5EC] dark:border-[#252A36] rounded-2xl p-7 sm:p-8 space-y-6">
            <div className="space-y-1.5">
              <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[#111827] dark:text-[#F3F4F6]">
                Enter your workspace
              </h2>
              <p className="text-[14px] text-[#4B5563] dark:text-[#9CA3AF]">
                Explore immediately with a pre-seeded builder profile or sign in with Google.
              </p>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={handleDemo}
                disabled={demoLoading}
                className="w-full h-11 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-[14px] font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <span>{demoLoading ? 'Preparing demo workspace...' : 'Continue as Demo User'}</span>
                <ArrowRight size={16} weight="regular" />
              </button>

              <button
                type="button"
                onClick={handleGoogle}
                className="w-full h-11 px-4 rounded-lg bg-[#F6F7F9] hover:bg-[#EEF0F4] dark:bg-[#1A1E28] dark:hover:bg-[#252A36] border border-[#E2E5EC] dark:border-[#252A36] text-[#111827] dark:text-[#F3F4F6] text-[14px] font-medium transition-colors flex items-center justify-center gap-2.5"
              >
                <GoogleIcon />
                <span>Continue with Google</span>
              </button>
            </div>

            {googleNotice && (
              <p className="text-[13px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF] bg-[#F6F7F9] dark:bg-[#1A1E28] border border-[#E2E5EC] dark:border-[#252A36] rounded-lg px-3.5 py-2.5">
                {googleNotice}
              </p>
            )}

            {error && (
              <p className="text-[13px] rounded-lg px-3.5 py-2.5 bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#450A0A]/50 dark:text-[#FCA5A5] border border-[#FECACA] dark:border-[#7F1D1D]">
                {error}
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

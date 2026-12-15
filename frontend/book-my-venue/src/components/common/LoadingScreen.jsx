import { useEffect } from 'react';
import { Building2 } from 'lucide-react';

export function LoadingScreen({ message = 'Loading...', fullScreen = true }) {
  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (savedTheme === 'light') {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`${fullScreen ? 'min-h-screen' : 'min-h-[320px]'} relative flex flex-col items-center justify-center overflow-hidden bg-slate-50 px-6 text-slate-900 transition-colors duration-300 dark:bg-[#080716] dark:text-white`}
    >
      {/* Subtle brand ambient glow matching Homepage palette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-72 w-72 rounded-full bg-pink-600/10 blur-3xl dark:bg-[#EA327A]/15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute translate-x-16 translate-y-12 h-60 w-60 rounded-full bg-[#6C3FFF]/10 blur-3xl dark:bg-[#6C3FFF]/15"
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        {/* Dual-ring emblem */}
        <div className="relative flex h-20 w-20 items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-slate-200 dark:border-white/10" />
          <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-pink-600 border-r-pink-500/40 animate-spin motion-reduce:animate-none dark:border-t-[#EA327A]" />
          <div
            className="absolute inset-2 rounded-full border-2 border-transparent border-b-[#6C3FFF]/60 animate-spin motion-reduce:animate-none"
            style={{ animationDirection: 'reverse', animationDuration: '1.4s' }}
          />
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-md shadow-pink-600/10 border border-slate-200/80 dark:bg-[#191830] dark:border-white/10">
            <Building2 size={20} className="text-pink-600 dark:text-[#EA327A]" />
          </div>
        </div>

        <p className="mt-5 text-base font-bold tracking-tight text-slate-900 dark:text-white">
          BookMy<span className="text-pink-600 dark:text-[#EA327A]">Venue</span>
        </p>
        <p className="mt-1 text-sm font-medium text-slate-500 dark:text-slate-400">
          {message}
        </p>

        {/* Subtle indeterminate progress track */}
        <div className="mt-4 h-1 w-36 overflow-hidden rounded-full bg-slate-200/90 dark:bg-white/10">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-pink-600 via-[#EA327A] to-[#6C3FFF] bmv-progress-bar motion-reduce:animate-none motion-reduce:w-full" />
        </div>
      </div>
    </div>
  );
}

export function SectionLoader({
  message = 'Loading...',
  variant = 'brand',
  className = 'py-16',
}) {
  const isOwner = variant === 'owner';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 px-4 text-center ${className}`}
    >
      <div className="relative flex h-11 w-11 items-center justify-center">
        <div
          className={`absolute inset-0 rounded-full border-2 ${
            isOwner ? 'border-gray-200' : 'border-slate-200 dark:border-white/10'
          }`}
        />
        <div
          className={`absolute inset-0 rounded-full border-2 border-transparent animate-spin motion-reduce:animate-none ${
            isOwner
              ? 'border-t-blue-600 border-r-blue-400/50'
              : 'border-t-pink-600 border-r-pink-400/40 dark:border-t-[#EA327A]'
          }`}
        />
      </div>
      {message && (
        <p
          className={`text-sm font-medium ${
            isOwner ? 'text-gray-500' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {message}
        </p>
      )}
    </div>
  );
}

export function VenueCardSkeletonGrid({ count = 6 }) {
  return (
    <div
      role="status"
      aria-label="Loading venues"
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex flex-col overflow-hidden rounded-2xl border bg-white border-slate-200 shadow-sm dark:bg-slate-900/50 dark:border-white/10 animate-pulse motion-reduce:animate-none"
        >
          <div className="h-48 w-full bg-slate-200 dark:bg-slate-800" />
          <div className="p-5 flex flex-col flex-1 space-y-3">
            <div className="flex justify-between items-center gap-3">
              <div className="h-5 w-3/4 rounded-md bg-slate-200 dark:bg-slate-800" />
              <div className="h-5 w-12 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="h-4 w-1/2 rounded bg-slate-200/80 dark:bg-slate-800/80" />
            <div className="mt-auto pt-4 border-t border-slate-100 dark:border-white/5 flex justify-between items-end">
              <div className="space-y-1.5">
                <div className="h-3 w-16 rounded bg-slate-200/80 dark:bg-slate-800/80" />
                <div className="h-6 w-20 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
              <div className="h-9 w-24 rounded-lg bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default LoadingScreen;

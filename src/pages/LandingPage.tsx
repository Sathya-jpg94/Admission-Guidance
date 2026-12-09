import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardCheck,
  GraduationCap,
  Menu,
  Moon,
  Sun,
  User,
  X,
  Zap,
} from 'lucide-react';
import { CosmicHoloField } from '../components/CosmicHoloField';
import { usePortal } from '../context/PortalContext';

function BrandMark() {
  return (
    <svg
      viewBox="0 0 40 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-8 w-9 shrink-0"
      aria-hidden="true"
    >
      {/* Graduation Cap */}
      <path d="M20 3L4 10.6L20 18.2L36 10.6L20 3Z" fill="#E9D4B5" />
      <path
        d="M10.5 14.8V21.2C10.5 23.6 14.8 25.5 20 25.5C25.2 25.5 29.5 23.6 29.5 21.2V14.8L20 19.3L10.5 14.8Z"
        fill="#DFC399"
      />
      <path
        d="M33.2 12.1V19.6"
        stroke="#E9D4B5"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx="33.2" cy="20.6" r="1.7" fill="#E9D4B5" />
      {/* Champagne Gold Swoosh Arc */}
      <path
        d="M5.5 22.8C9.8 29.8 16.5 32.5 23.4 31.4C28.8 30.5 32.8 27.6 35.2 23.5"
        stroke="#B57E42"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CoinsStackIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <ellipse cx="17" cy="7.5" rx="6.2" ry="2.6" stroke="currentColor" strokeWidth="1.9" />
      <path d="M10.8 7.5V11.3C10.8 12.7 13.6 13.9 17 13.9C20.4 13.9 23.2 12.7 23.2 11.3V7.5" stroke="currentColor" strokeWidth="1.9" />
      <path d="M10.8 11.3V15.1C10.8 16.5 13.6 17.7 17 17.7C20.4 17.7 23.2 16.5 23.2 15.1V11.3" stroke="currentColor" strokeWidth="1.9" />
      <path d="M10.8 15.1V18.9C10.8 20.3 13.6 21.5 17 21.5C20.4 21.5 23.2 20.3 23.2 18.9V15.1" stroke="currentColor" strokeWidth="1.9" />
      <ellipse cx="10.2" cy="14.5" rx="5.4" ry="2.2" fill="#B57E42" stroke="currentColor" strokeWidth="1.9" className="dark:fill-[#071830]" />
      <path d="M4.8 14.5V18.1C4.8 19.3 7.2 20.3 10.2 20.3C13.2 20.3 15.6 19.3 15.6 18.1V14.5" stroke="currentColor" strokeWidth="1.9" />
      <path d="M4.8 18.1V21.7C4.8 22.9 7.2 23.9 10.2 23.9C13.2 23.9 15.6 22.9 15.6 21.7V18.1" stroke="currentColor" strokeWidth="1.9" />
    </svg>
  );
}

const NAV_LINKS = [
  { label: 'Explore Colleges', to: '/colleges' },
  { label: 'Eligibility', to: '/eligibility' },
  { label: 'AI Assistant', to: '/assistant' },
  { label: 'Scholarships', to: '/scholarships' },
  { label: 'Knowledge Base', to: '/knowledge' },
];

const HERO_STREAMS: Array<{ label: string; streamValue: string; examCode: string }> = [
  { label: 'Engineering', streamValue: 'Engineering', examCode: 'AP_EAPCET' },
  { label: 'Medical', streamValue: 'Medical – MBBS', examCode: 'NEET_UG' },
  { label: 'Pharmacy', streamValue: 'Pharmacy', examCode: 'AP_EAPCET_BIPC' },
  { label: 'Law', streamValue: 'Law', examCode: 'AP_LAWCET' },
  { label: 'Commerce', streamValue: 'Commerce – B.Com', examCode: 'AP_OAMDC' },
  { label: 'Arts & Sciences', streamValue: 'Science – B.Sc', examCode: 'AP_OAMDC' },
];

const FEATURE_CARDS = [
  {
    title: 'College Details',
    description: 'Explore course, intake, approvals and official college information.',
    to: '/colleges',
    tone: 'navy' as const,
    iconType: 'cap' as const,
  },
  {
    title: 'Fees & Cutoffs',
    description: 'Check previous year cutoffs and complete fee structures.',
    to: '/colleges',
    tone: 'gold' as const,
    iconType: 'coins' as const,
  },
  {
    title: 'Eligibility Check',
    description: 'Know your eligibility for Engineering, Medical, Pharmacy, and more.',
    to: '/eligibility',
    tone: 'navy' as const,
    iconType: 'clipboard' as const,
  },
  {
    title: 'AI Guidance',
    description: 'Get personalized college and course suggestions based on your potential.',
    to: '/assistant',
    tone: 'gold' as const,
    iconType: 'zap' as const,
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const { user, openAuthModal, theme, toggleTheme, updateStudentContext } = usePortal();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const handleStreamClick = (streamValue: string, examCode: string) => {
    updateStudentContext({ stream: streamValue, examCode });
    navigate('/colleges');
  };

  return (
    <div className="rp-navy-sand-portal relative min-h-screen flex flex-col bg-[#E9D4B5] text-[#071830] dark:bg-[#071830] dark:text-[#F4E7D3] overflow-x-hidden">
      <CosmicHoloField active={theme === 'dark'} palette="navy-gold" />

      {/* Top Navigation Bar — Deep Navy Blue Dashboard Header with Champagne Gold Accents */}
      <header className="sticky top-0 z-30 border-b border-[#B57E42]/45 bg-[#071830] text-[#F4E7D3] shadow-sm">
        <div className="mx-auto flex h-[72px] max-w-[1380px] items-center justify-between gap-6 px-5 sm:px-8 lg:px-10">
          {/* Brand + Nav Links grouped smoothly */}
          <div className="flex items-center gap-6 lg:gap-8 min-w-0">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B57E42] rounded-md"
            >
              <BrandMark />
              <span className="font-display text-[20px] sm:text-[21px] font-extrabold tracking-[-0.02em] text-[#F4E7D3]">
                ResearchPilot AI
              </span>
            </Link>

            <span
              aria-hidden="true"
              className="hidden lg:block h-5 w-px bg-[#B57E42]/50 shrink-0"
            />

            <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-7 xl:gap-9">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="text-[15px] font-medium text-[#E9D4B5] hover:text-[#DFC399] transition-colors whitespace-nowrap shrink-0"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Right Action Controls: Sign In + Theme Toggle */}
          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-[10px] bg-[#B57E42] px-4 py-2 text-[14px] font-semibold text-[#071830] shadow-sm hover:bg-[#C99457] transition-colors whitespace-nowrap shrink-0"
              >
                <User className="h-4 w-4 shrink-0" />
                <span>Dashboard</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="inline-flex items-center gap-2 rounded-[10px] bg-[#B57E42] px-4 py-2 text-[14px] font-semibold text-[#071830] shadow-sm hover:bg-[#C99457] transition-colors whitespace-nowrap shrink-0"
              >
                <User className="h-4 w-4 shrink-0" />
                <span>Sign In</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to warm sand light mode' : 'Switch to navy dark mode'}
              title={theme === 'dark' ? 'Switch to Warm Sand Mode' : 'Switch to Deep Navy Dark Mode'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#B57E42]/50 bg-[#101F30] text-[#E9D4B5] hover:border-[#DFC399] hover:text-[#DFC399] transition-colors shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open navigation menu'}
              className="inline-flex lg:hidden h-10 w-10 items-center justify-center rounded-[10px] border border-[#B57E42]/50 bg-[#101F30] text-[#E9D4B5]"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Dropdown */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#B57E42]/35 bg-[#071830] px-5 py-4">
            <nav className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#E9D4B5] hover:bg-[#101F30] hover:text-[#DFC399]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        )}
      </header>

      {/* Main Portal Landing Canvas — Warm Sand backdrop */}
      <main className="relative z-10 flex flex-1 flex-col justify-between">
        {/* Hero Band */}
        <section className="relative flex-1 flex items-center w-full overflow-hidden bg-[#E9D4B5] dark:bg-transparent min-h-[470px] lg:min-h-[520px]">
          {/* Right-side Sunny Campus & Students Visual (Desktop Flush-Right Seamless Blend) */}
          <div className="pointer-events-none hidden lg:block absolute inset-y-0 right-0 w-[64%] xl:w-[65%] overflow-hidden">
            {!heroImgFailed ? (
              <>
                <img
                  src="/assets/hero-campus-students.png"
                  alt="Indian university students holding laptops, notebooks, and a tablet on a sunny university campus"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover object-right-bottom select-none"
                />
                {/* Soft left-edge feather into Warm Sand / Deep Navy background */}
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-48 bg-gradient-to-r from-[#E9D4B5] via-[#E9D4B5]/85 to-transparent dark:from-[#071830] dark:via-[#071830]/85"
                />
                {/* Subtle top & bottom edge softening into Warm Sand / Deep Navy */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-[#E9D4B5]/55 to-transparent dark:from-[#071830]/65"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#E9D4B5]/70 to-transparent dark:from-[#071830]/75"
                />
              </>
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-[#DFC399] via-[#E9D4B5] to-[#C8A26B] dark:from-[#101F30] dark:to-[#071830]" />
            )}
          </div>

          <div className="relative z-10 w-full mx-auto max-w-[1380px] px-5 sm:px-8 lg:px-10 py-10 sm:py-12 lg:py-14">
            <div className="max-w-[540px] lg:max-w-[520px] xl:max-w-[560px]">
              {/* Burnished Champagne Gold Kicker */}
              <p className="text-[15px] sm:text-[16px] font-semibold tracking-[-0.01em] text-[#8C5C27] dark:text-[#DFC399]">
                Your Future. Your Potential. Our Guidance.
              </p>

              {/* Bold Deep Navy Display Headline with Curved Champagne Gold Underline under "confidence." */}
              <h1
                className="mt-3.5 font-display font-extrabold tracking-[-0.03em] text-[#071830] dark:text-[#F4E7D3]"
                style={{ fontSize: 'clamp(2.55rem, 4.4vw, 3.95rem)', lineHeight: 1.08 }}
              >
                <span className="block">Plan your college</span>
                <span className="block">admission with</span>
                <span className="relative inline-block pb-2.5">
                  confidence.
                  <svg
                    viewBox="0 0 260 20"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="pointer-events-none absolute -bottom-1 left-[14%] w-[78%] h-4"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 14.5C72 3.5 182 2.5 256 12.5"
                      stroke="#B57E42"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </h1>

              {/* Primary Navy + Secondary Champagne Gold Action Buttons */}
              <div className="mt-9 sm:mt-11 flex flex-wrap items-center gap-3.5">
                <Link
                  to="/colleges"
                  className="inline-flex items-center gap-2.5 rounded-[10px] bg-[#071830] px-6 py-3.5 text-[15px] font-semibold text-[#F4E7D3] shadow-md shadow-[#071830]/20 hover:bg-[#101F30] transition-colors whitespace-nowrap dark:bg-[#B57E42] dark:text-[#071830] dark:hover:bg-[#C99457]"
                >
                  <span>Explore Colleges</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>

                <Link
                  to="/eligibility"
                  className="inline-flex items-center justify-center rounded-[10px] border border-[#B57E42] bg-[#DFC399] px-6 py-3.5 text-[15px] font-semibold text-[#071830] shadow-xs hover:bg-[#D2B07E] transition-colors whitespace-nowrap dark:border-[#B57E42]/60 dark:bg-[#101F30] dark:text-[#F4E7D3] dark:hover:bg-[#1B3252]"
                >
                  Eligibility &amp; Fees
                </Link>
              </div>

              {/* Unboxed Stream Links Strip */}
              <div className="mt-12 sm:mt-14 lg:mt-16 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] font-semibold text-[#071830] dark:text-[#E9D4B5]">
                {HERO_STREAMS.map((item, idx) => (
                  <React.Fragment key={item.label}>
                    {idx > 0 && (
                      <span aria-hidden="true" className="text-[#8C5C27] dark:text-[#B57E42] select-none">
                        ·
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleStreamClick(item.streamValue, item.examCode)}
                      className="hover:text-[#8C5C27] dark:hover:text-[#DFC399] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {item.label}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* Mobile / Tablet Stacked Campus Image */}
            {!heroImgFailed && (
              <div className="mt-8 overflow-hidden rounded-2xl border border-[#B57E42]/50 lg:hidden">
                <img
                  src="/assets/hero-campus-students.png"
                  alt="Indian university students holding laptops, notebooks, and a tablet on a sunny university campus"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-auto object-cover"
                />
              </div>
            )}
          </div>
        </section>

        {/* Bottom 4 Champagne Gold Feature Cards Strip */}
        <section
          aria-label="Portal highlights"
          className="relative z-10 w-full bg-[#E9D4B5] dark:bg-transparent py-6 lg:py-7"
        >
          <div className="mx-auto max-w-[1380px] px-5 sm:px-8 lg:px-10">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
              {FEATURE_CARDS.map((card) => {
                const isGold = card.tone === 'gold';
                return (
                  <Link
                    key={card.title}
                    to={card.to}
                    className="group flex items-center gap-4 rounded-[14px] border border-[#B57E42]/75 bg-[#DFC399] px-4 py-4 shadow-[0_2px_12px_rgba(7,24,48,0.08)] hover:border-[#071830] hover:bg-[#D8B888] transition-all duration-150 dark:border-[#B57E42]/45 dark:bg-[#101F30] dark:hover:border-[#DFC399]"
                  >
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
                        isGold
                          ? 'bg-[#B57E42] text-[#071830] dark:bg-[#B57E42]/25 dark:text-[#DFC399]'
                          : 'bg-[#071830] text-[#E9D4B5] dark:bg-[#071830] dark:border dark:border-[#B57E42]/45 dark:text-[#DFC399]'
                      }`}
                    >
                      {card.iconType === 'cap' && <GraduationCap className="h-6 w-6 stroke-[1.9]" />}
                      {card.iconType === 'coins' && <CoinsStackIcon className="h-6 w-6" />}
                      {card.iconType === 'clipboard' && <ClipboardCheck className="h-6 w-6 stroke-[1.9]" />}
                      {card.iconType === 'zap' && <Zap className="h-6 w-6 stroke-[1.9]" />}
                    </div>

                    <div className="min-w-0">
                      <h2 className="font-display text-[15px] font-bold text-[#071830] group-hover:text-[#101F30] dark:text-[#F4E7D3] dark:group-hover:text-[#DFC399] transition-colors">
                        {card.title}
                      </h2>
                      <p className="mt-0.5 text-[12.5px] leading-[1.45] text-[#273B56] dark:text-[#E9D4B5]">
                        {card.description}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom Organic Champagne-Gold & Deep Navy Sweeping Wave */}
        <div className="relative z-10 w-full leading-none overflow-hidden shrink-0" aria-hidden="true">
          <svg
            viewBox="0 0 1440 84"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            preserveAspectRatio="none"
            className="block w-full h-[52px] sm:h-[68px] lg:h-[78px]"
          >
            <defs>
              <linearGradient id="rpWaveGold" x1="0%" y1="50%" x2="100%" y2="50%">
                <stop offset="0%" stopColor="#C99658" />
                <stop offset="45%" stopColor="#B57E42" />
                <stop offset="100%" stopColor="#94622B" />
              </linearGradient>
              <linearGradient id="rpWaveNavy" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#071830" />
                <stop offset="52%" stopColor="#101F30" />
                <stop offset="100%" stopColor="#051122" />
              </linearGradient>
            </defs>
            {/* Upper Champagne Gold Ribbon Wave */}
            <path
              d="M0 24C160 18 330 48 560 56C820 65 1070 42 1265 18C1345 8 1405 6 1440 8V84H0V24Z"
              fill="url(#rpWaveGold)"
            />
            {/* Foreground Deep Navy Wave */}
            <path
              d="M0 36C185 30 390 66 675 68C965 70 1190 48 1440 34V84H0V36Z"
              fill="url(#rpWaveNavy)"
            />
          </svg>
        </div>
      </main>
    </div>
  );
}

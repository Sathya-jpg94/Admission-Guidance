import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Award,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Compass,
  Database,
  Download,
  FileText,
  GitCompare,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  User,
  X,
} from 'lucide-react';
import { usePortal, type SupportedLanguage } from '../context/PortalContext';
import { downloadProjectArchive } from '../services/downloadProject';
import { AiSideDrawer } from './AiSideDrawer';
import { CosmicHoloField } from './CosmicHoloField';

interface NavGroup {
  label: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { to: '/dashboard', label: 'Student Dashboard', icon: LayoutDashboard },
      { to: '/dashboard#journey', label: 'Admission Journey', icon: Compass },
    ],
  },
  {
    label: 'Admission Guidance',
    items: [
      { to: '/assistant', label: 'AI Assistant', icon: MessageSquare },
      { to: '/eligibility', label: 'Eligibility Checker', icon: CheckCircle2 },
      { to: '/colleges', label: 'College Explorer', icon: GraduationCap },
      { to: '/compare', label: 'College Comparison', icon: GitCompare },
      { to: '/courses', label: 'Course Advisor', icon: BookOpen },
    ],
  },
  {
    label: 'Student Services',
    items: [
      { to: '/scholarships', label: 'Scholarships & Fees', icon: Award },
      { to: '/documents', label: 'Document Center', icon: FileText },
      { to: '/saved', label: 'Saved Colleges', icon: Bookmark },
    ],
  },
  {
    label: 'Information',
    items: [
      { to: '/knowledge', label: 'Knowledge Center', icon: Database },
      { to: '/help', label: 'Help & Official Links', icon: HelpCircle },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
  {
    label: 'Administration',
    items: [{ to: '/admin', label: 'Admin Dashboard', icon: ShieldCheck }],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Student Dashboard',
  '/assistant': 'ResearchPilot AI Assistant',
  '/eligibility': 'Eligibility Checker',
  '/colleges': 'College Explorer',
  '/compare': 'College Comparison',
  '/courses': 'Course & Career Advisor',
  '/scholarships': 'Scholarships & Education Costs',
  '/documents': 'Document Center',
  '/saved': 'Saved Colleges',
  '/knowledge': 'Knowledge Center',
  '/help': 'Help & Official Portals',
  '/settings': 'Settings & Preferences',
  '/admin': 'Admin Dashboard',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const {
    user,
    logout,
    openAuthModal,
    academicYear,
    setAcademicYear,
    language,
    setLanguage,
    theme,
    toggleTheme,
    compareCodes,
    savedCollegeIds,
    studentContext,
    updateStudentContext,
    aiDrawerOpen,
    openAiDrawer,
    closeAiDrawer,
  } = usePortal();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [contextBarOpen, setContextBarOpen] = useState(true);
  const mainRef = useRef<HTMLElement | null>(null);

  const pageTitle = ROUTE_TITLES[location.pathname] || 'Portal';
  const isAssistantRoute = location.pathname === '/assistant';

  useEffect(() => {
    if (!location.hash && mainRef.current) {
      mainRef.current.scrollTo({ top: 0 });
    }
  }, [location.pathname, location.hash]);

  const isActive = (to: string) => {
    if (to.includes('#')) {
      return location.pathname + location.hash === to;
    }
    return location.pathname === to && !location.hash;
  };

  return (
    <div className="rp-navy-sand-portal relative h-screen overflow-hidden bg-[#E9D4B5] text-[#071830] dark:bg-transparent dark:text-[#F4E7D3] flex flex-col">
      <CosmicHoloField active={theme === 'dark'} palette="navy-gold" />

      {/* Unobtrusive independent-guidance notice */}
      <div className="relative z-10 shrink-0 bg-[#051122] rp-holo-bar border-b border-[#B57E42]/40 px-4 py-1.5 text-center text-xs text-[#E9D4B5]">
        ResearchPilot AI — Universal Intelligence &amp; Independent Admission Guidance. Verify official schedules directly on official portals.
      </div>

      <div className="relative z-10 flex flex-1 min-h-0 overflow-hidden">
        {/* Desktop Collapsible Navy Blue Sidebar */}
        <aside
          aria-label="Primary portal navigation"
          className={`hidden lg:flex h-full flex-col border-r border-[#B57E42]/40 bg-[#071830] rp-nav-chrome transition-[width] duration-200 shrink-0 overflow-hidden ${
            collapsed ? 'w-[72px]' : 'w-[256px]'
          }`}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#B57E42]/30 px-4">
            {!collapsed && (
              <Link
                to="/"
                className="font-display text-base font-bold tracking-tight text-[#E9D4B5] hover:text-[#DFC399] whitespace-nowrap shrink-0"
              >
                ResearchPilot AI
              </Link>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-md p-1.5 text-[#E9D4B5]/80 hover:bg-[#101F30] hover:text-[#DFC399]"
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                {!collapsed && (
                  <p className="px-2.5 mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#B57E42]">
                    {group.label}
                  </p>
                )}
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isActive(item.to);
                    return (
                      <li key={item.to}>
                        <Link
                          to={item.to}
                          title={collapsed ? item.label : undefined}
                          className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#B57E42] text-[#071830] font-semibold shadow-xs'
                              : 'text-[#E9D4B5] hover:bg-[#101F30] hover:text-[#F4E7D3]'
                          }`}
                        >
                          <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#071830]' : 'text-[#B57E42]'}`} />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                          {!collapsed && item.to === '/compare' && compareCodes.length > 0 && (
                            <span className={`ml-auto text-xs font-mono tabular-nums ${active ? 'text-[#071830]' : 'text-[#DFC399]'}`}>
                              {compareCodes.length}
                            </span>
                          )}
                          {!collapsed && item.to === '/saved' && savedCollegeIds.length > 0 && (
                            <span className={`ml-auto text-xs font-mono tabular-nums ${active ? 'text-[#071830]' : 'text-[#DFC399]'}`}>
                              {savedCollegeIds.length}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="shrink-0 border-t border-[#B57E42]/30 p-2.5">
            <button
              type="button"
              onClick={() => {
                downloadProjectArchive().catch(() => {});
              }}
              title="Download Whole Project (.zip)"
              className="flex w-full items-center justify-center gap-2 rounded-md border border-[#B57E42]/50 bg-[#101F30] px-2.5 py-2 text-xs font-semibold text-[#E9D4B5] hover:border-[#DFC399] hover:bg-[#B57E42] hover:text-[#071830] transition-colors"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              {!collapsed && <span className="truncate">Download Project (.zip)</span>}
            </button>
          </div>
        </aside>

        {/* Mobile Navigation Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
            <div className="fixed inset-0 bg-[#071830]/70" onClick={() => setMobileOpen(false)} />
            <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#071830] border-r border-[#B57E42]/40 text-[#E9D4B5]">
              <div className="flex h-14 items-center justify-between border-b border-[#B57E42]/30 px-4">
                <Link
                  to="/"
                  onClick={() => setMobileOpen(false)}
                  className="font-display text-base font-bold text-[#E9D4B5]"
                >
                  ResearchPilot AI
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-md p-2 text-[#E9D4B5] hover:bg-[#101F30]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
                {NAV_GROUPS.map((group) => (
                  <div key={group.label}>
                    <p className="px-2.5 mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#B57E42]">
                      {group.label}
                    </p>
                    <ul className="space-y-1">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = isActive(item.to);
                        return (
                          <li key={item.to}>
                            <Link
                              to={item.to}
                              onClick={() => setMobileOpen(false)}
                              className={`flex min-h-[44px] items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${
                                active
                                  ? 'bg-[#B57E42] text-[#071830] font-semibold'
                                  : 'text-[#E9D4B5] hover:bg-[#101F30]'
                              }`}
                            >
                              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#071830]' : 'text-[#B57E42]'}`} />
                              <span>{item.label}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </nav>
              <div className="shrink-0 border-t border-[#B57E42]/30 p-3">
                <button
                  type="button"
                  onClick={() => {
                    downloadProjectArchive().catch(() => {});
                    setMobileOpen(false);
                  }}
                  className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-md border border-[#B57E42]/50 bg-[#101F30] px-3 py-2 text-xs font-semibold text-[#E9D4B5] hover:bg-[#B57E42] hover:text-[#071830]"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>Download Project (.zip)</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Workspace Column — Navy Blue header & context bar, Warm Sand scrollable canvas */}
        <div className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
          <header className="shrink-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#B57E42]/40 bg-[#071830] rp-nav-chrome px-4 lg:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-md p-2 text-[#E9D4B5] hover:bg-[#101F30] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
                <Link to="/" className="text-[#E9D4B5]/75 hover:text-[#DFC399] whitespace-nowrap hidden sm:inline">
                  Portal
                </Link>
                <span aria-hidden="true" className="text-[#B57E42] hidden sm:inline">/</span>
                <span className="font-semibold text-[#F4E7D3] truncate">{pageTitle}</span>
              </nav>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <label className="sr-only" htmlFor="cycle-select">Admission Cycle</label>
              <select
                id="cycle-select"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="hidden sm:block rounded-md border border-[#B57E42]/45 bg-[#101F30] px-2.5 py-1.5 text-xs font-medium text-[#F4E7D3] focus:border-[#DFC399] focus:outline-none"
              >
                <option value="2026-27">Cycle 2026–27</option>
                <option value="2025-26">Cycle 2025–26</option>
              </select>

              <label className="sr-only" htmlFor="lang-select">Language</label>
              <select
                id="lang-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="rounded-md border border-[#B57E42]/45 bg-[#101F30] px-2.5 py-1.5 text-xs font-medium text-[#F4E7D3] focus:border-[#DFC399] focus:outline-none"
              >
                <option value="en">English</option>
                <option value="te">తెలుగు</option>
                <option value="hi">हिन्दी</option>
              </select>

              <button
                type="button"
                onClick={() => setContextBarOpen((v) => !v)}
                title="Toggle Shared Live Student Profile Bar"
                className={`hidden md:inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  contextBarOpen
                    ? 'border-[#B57E42] bg-[#B57E42]/25 text-[#E9D4B5]'
                    : 'border-[#B57E42]/40 text-[#E9D4B5]/80 hover:bg-[#101F30]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Profile Bar
              </button>

              {!isAssistantRoute && (
                <button
                  type="button"
                  onClick={() => (aiDrawerOpen ? closeAiDrawer() : openAiDrawer())}
                  title="Open docked AI Admission Co-Pilot side-drawer"
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    aiDrawerOpen
                      ? 'border-[#DFC399] bg-[#DFC399] text-[#071830]'
                      : 'border-[#B57E42] bg-[#B57E42] text-[#071830] hover:bg-[#C99457]'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  AI Co-Pilot
                </button>
              )}

              {user ? (
                <div className="flex items-center gap-2">
                  <Link
                    to="/settings"
                    className="hidden md:flex items-center gap-1.5 rounded-md border border-[#B57E42]/45 px-2.5 py-1.5 text-xs font-medium text-[#F4E7D3] hover:bg-[#101F30] whitespace-nowrap"
                  >
                    <User className="h-3.5 w-3.5 text-[#B57E42]" />
                    <span className="max-w-[120px] truncate">{user.full_name}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={logout}
                    title="Sign out"
                    className="rounded-md border border-[#B57E42]/45 p-1.5 text-[#E9D4B5] hover:bg-[#101F30] hover:text-[#DFC399]"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="rounded-md bg-[#B57E42] px-3.5 py-1.5 text-xs font-semibold text-[#071830] hover:bg-[#C99457] whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
              )}

              {/* Top-Right Dark / Light Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to warm sand light mode' : 'Switch to navy dark mode'}
                title={theme === 'dark' ? 'Switch to Warm Sand Mode' : 'Switch to Deep Navy Dark Mode'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#B57E42]/50 bg-[#101F30] text-[#E9D4B5] hover:border-[#DFC399] hover:text-[#DFC399] transition-colors"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </header>

          {/* Shared Global Student Context Bar — live editable across every screen */}
          {contextBarOpen && (
            <div className="shrink-0 border-b border-[#B57E42]/35 bg-[#101F30] rp-context-chrome px-4 py-1.5 lg:px-6">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#DFC399] mr-1">
                  Live Student Context
                </span>

                <label className="inline-flex items-center gap-1 rounded border border-[#B57E42]/50 bg-[#071830] px-2 py-0.5">
                  <span className="text-[11px] text-[#E9D4B5]/75">Stream:</span>
                  <select
                    aria-label="Global Stream"
                    value={studentContext.stream}
                    onChange={(e) => {
                      const nextStream = e.target.value;
                      const defaultExam =
                        nextStream.includes('Medical') || nextStream.includes('Dental')
                          ? 'NEET_UG'
                          : nextStream === 'Engineering'
                          ? 'AP_EAPCET'
                          : nextStream === 'Law'
                          ? 'AP_LAWCET'
                          : nextStream === 'Pharmacy' || nextStream === 'Agriculture' || nextStream === 'Nursing' || nextStream === 'Allied Health Sciences'
                          ? 'AP_EAPCET_BIPC'
                          : 'AP_OAMDC';
                      updateStudentContext({ stream: nextStream, examCode: defaultExam });
                    }}
                    className="bg-transparent text-xs font-semibold text-[#F4E7D3] focus:outline-none"
                  >
                    <option value="Engineering">Engineering</option>
                    <option value="Medical – MBBS">Medical – MBBS</option>
                    <option value="Dental – BDS">Dental – BDS</option>
                    <option value="Pharmacy">Pharmacy</option>
                    <option value="Agriculture">Agriculture</option>
                    <option value="Nursing">Nursing</option>
                    <option value="Allied Health Sciences">Allied Health</option>
                    <option value="Law">Law</option>
                    <option value="Arts – BA">Arts – BA</option>
                    <option value="Science – B.Sc">Science – B.Sc</option>
                    <option value="Commerce – B.Com">Commerce – B.Com</option>
                    <option value="BBA & BCA">BBA &amp; BCA</option>
                  </select>
                </label>

                <label className="inline-flex items-center gap-1 rounded border border-[#B57E42]/50 bg-[#071830] px-2 py-0.5">
                  <span className="text-[11px] text-[#E9D4B5]/75">Exam:</span>
                  <select
                    aria-label="Global Exam"
                    value={studentContext.examCode}
                    onChange={(e) => updateStudentContext({ examCode: e.target.value })}
                    className="bg-transparent text-xs font-semibold text-[#F4E7D3] focus:outline-none"
                  >
                    <option value="AP_EAPCET">AP EAPCET</option>
                    <option value="TG_EAPCET">TG EAPCET</option>
                    <option value="NEET_UG">NEET UG</option>
                    <option value="AP_EAPCET_BIPC">AP EAPCET BiPC</option>
                    <option value="JEE_MAIN">JEE Main</option>
                    <option value="AP_LAWCET">AP LAWCET</option>
                    <option value="CLAT">CLAT</option>
                    <option value="AP_OAMDC">AP OAMDC</option>
                  </select>
                </label>

                <label className="inline-flex items-center gap-1 rounded border border-[#B57E42]/50 bg-[#071830] px-2 py-0.5">
                  <span className="text-[11px] text-[#E9D4B5]/75">Rank:</span>
                  <input
                    type="number"
                    min={1}
                    aria-label="Global Entrance Rank"
                    value={studentContext.rank ?? ''}
                    onChange={(e) =>
                      updateStudentContext({ rank: e.target.value ? Number(e.target.value) : null })
                    }
                    placeholder="15000"
                    className="w-20 bg-transparent font-mono text-xs font-semibold tabular-nums text-[#DFC399] focus:outline-none"
                  />
                </label>

                <label className="inline-flex items-center gap-1 rounded border border-[#B57E42]/50 bg-[#071830] px-2 py-0.5">
                  <span className="text-[11px] text-[#E9D4B5]/75">Category:</span>
                  <select
                    aria-label="Global Category"
                    value={studentContext.category}
                    onChange={(e) => updateStudentContext({ category: e.target.value })}
                    className="bg-transparent text-xs font-semibold text-[#F4E7D3] focus:outline-none"
                  >
                    <option value="OC">OC</option>
                    <option value="EWS">EWS</option>
                    <option value="BC-A">BC-A</option>
                    <option value="BC-B">BC-B</option>
                    <option value="BC-D">BC-D</option>
                    <option value="SC">SC</option>
                    <option value="ST">ST</option>
                  </select>
                </label>

                <label className="hidden xl:inline-flex items-center gap-1 rounded border border-[#B57E42]/50 bg-[#071830] px-2 py-0.5">
                  <span className="text-[11px] text-[#E9D4B5]/75">District:</span>
                  <input
                    type="text"
                    aria-label="Global Preferred District"
                    value={studentContext.district}
                    onChange={(e) => updateStudentContext({ district: e.target.value })}
                    placeholder="Any AP/TS"
                    className="w-24 bg-transparent text-xs font-medium text-[#F4E7D3] placeholder:text-[#E9D4B5]/50 focus:outline-none"
                  />
                </label>

                <label className="hidden lg:inline-flex items-center gap-1 rounded border border-[#B57E42]/50 bg-[#071830] px-2 py-0.5">
                  <span className="text-[11px] text-[#E9D4B5]/75">Max Budget:</span>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    aria-label="Global Annual Max Budget"
                    value={studentContext.maxBudget ?? ''}
                    onChange={(e) =>
                      updateStudentContext({ maxBudget: e.target.value ? Number(e.target.value) : null })
                    }
                    placeholder="₹150000"
                    className="w-20 bg-transparent font-mono text-xs font-semibold tabular-nums text-[#DFC399] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Scrollable Main Content + Docked Right-Side AI Co-Pilot Drawer */}
          <div className="flex flex-1 min-h-0 overflow-hidden relative">
            <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 lg:p-8">
              {children}
            </main>
            {!isAssistantRoute && <AiSideDrawer />}
          </div>
        </div>
      </div>
    </div>
  );
}

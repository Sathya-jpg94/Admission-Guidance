import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from '../services/api';
import type { AuthUser, StudentLiveContext } from '../types/portal';

export type SupportedLanguage = 'en' | 'te' | 'hi';
export type ThemeMode = 'light' | 'dark';
export type TextSizeMode = 'standard' | 'large';
export type ResponseLengthMode = 'concise' | 'balanced' | 'detailed';

export type FitBand = 'Safe' | 'Target' | 'Reach' | 'Merit';

export function evaluateRankFit(closingRank: number | null | undefined, userRank: number | null | undefined): FitBand {
  if (!closingRank || !userRank || userRank <= 0) return 'Merit';
  const ratio = userRank / closingRank;
  if (ratio <= 0.85) return 'Safe';
  if (ratio <= 1.18) return 'Target';
  return 'Reach';
}

const DEFAULT_STUDENT_CONTEXT: StudentLiveContext = {
  stream: 'Engineering',
  examCode: 'AP_EAPCET',
  rank: 15000,
  category: 'OC',
  district: '',
  maxBudget: 150000,
  familyIncome: 250000,
};

interface PortalContextValue {
  user: AuthUser | null;
  setSession: (token: string, user: AuthUser) => void;
  logout: () => Promise<void>;
  authModalOpen: boolean;
  openAuthModal: (mode?: 'login' | 'register') => void;
  closeAuthModal: () => void;
  authModalMode: 'login' | 'register';

  academicYear: string;
  setAcademicYear: (year: string) => void;
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  textSize: TextSizeMode;
  setTextSize: (size: TextSizeMode) => void;
  reducedMotion: boolean;
  setReducedMotion: (val: boolean) => void;
  responseLength: ResponseLengthMode;
  setResponseLength: (len: ResponseLengthMode) => void;

  // Shared Global Student Context (live across all modules)
  studentContext: StudentLiveContext;
  updateStudentContext: (patch: Partial<StudentLiveContext>) => void;

  // Docked Right-Side AI Co-Pilot Drawer
  aiDrawerOpen: boolean;
  aiDrawerPrompt: string | null;
  openAiDrawer: (prompt?: string) => void;
  closeAiDrawer: () => void;
  clearAiDrawerPrompt: () => void;

  compareCodes: string[];
  toggleCompareCode: (code: string) => void;
  setCompareCodes: (codes: string[]) => void;

  savedCollegeIds: number[];
  refreshSavedColleges: () => Promise<void>;
  toggleSaveCollege: (collegeId: number) => Promise<void>;
  reorderSavedColleges: (orderedIds: number[]) => void;
}

const PortalContext = createContext<PortalContextValue | undefined>(undefined);

const LS_CTX_KEY = 'rp_student_live_ctx_v1';
const LS_SAVED_KEY = 'rp_saved_college_ids_v1';
const LS_THEME_KEY = 'rp_theme_mode_v2';

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');

  const [academicYear, setAcademicYear] = useState('2026-27');
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(LS_THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });
  const [textSize, setTextSize] = useState<TextSizeMode>('standard');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [responseLength, setResponseLength] = useState<ResponseLengthMode>('balanced');

  const [studentContext, setStudentContext] = useState<StudentLiveContext>(() => {
    try {
      const raw = window.localStorage.getItem(LS_CTX_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StudentLiveContext>;
        return { ...DEFAULT_STUDENT_CONTEXT, ...parsed };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_STUDENT_CONTEXT;
  });

  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiDrawerPrompt, setAiDrawerPrompt] = useState<string | null>(null);

  const [compareCodes, setCompareCodes] = useState<string[]>(['VRSE', 'PVPS', 'VVIT']);
  const [savedCollegeIds, setSavedCollegeIds] = useState<number[]>(() => {
    try {
      const raw = window.localStorage.getItem(LS_SAVED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x): x is number => typeof x === 'number');
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') html.classList.add('dark');
    else html.classList.remove('dark');
    try {
      window.localStorage.setItem(LS_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    if (textSize === 'large') html.classList.add('text-large');
    else html.classList.remove('text-large');
  }, [textSize]);

  useEffect(() => {
    const html = document.documentElement;
    if (reducedMotion) html.classList.add('reduce-motion');
    else html.classList.remove('reduce-motion');
  }, [reducedMotion]);

  const updateStudentContext = useCallback((patch: Partial<StudentLiveContext>) => {
    setStudentContext((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(LS_CTX_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const persistLocalSaved = useCallback((ids: number[]) => {
    try {
      window.localStorage.setItem(LS_SAVED_KEY, JSON.stringify(ids));
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshSavedColleges = useCallback(async () => {
    try {
      const data = await apiFetch<{ saved_colleges: Array<{ college_id: number }> }>('/saved-colleges');
      const serverIds = (data.saved_colleges || []).map((s) => s.college_id);
      setSavedCollegeIds((prev) => {
        // Preserve user's custom priority order while syncing additions/deletions from server
        const ordered = prev.filter((id) => serverIds.includes(id));
        const additions = serverIds.filter((id) => !ordered.includes(id));
        const merged = [...ordered, ...additions];
        persistLocalSaved(merged);
        return merged;
      });
    } catch {
      // Keep local shortlist for guests
    }
  }, [persistLocalSaved]);

  const setSession = useCallback(
    (token: string, nextUser: AuthUser) => {
      setAuthToken(token);
      setUser(nextUser);
      setAuthModalOpen(false);
      apiFetch<Record<string, unknown>>('/settings')
        .then((s) => {
          if (s.theme === 'dark' || s.theme === 'light') setTheme(s.theme);
          if (s.text_size === 'large' || s.text_size === 'standard') setTextSize(s.text_size);
          if (typeof s.reduced_motion === 'number') setReducedMotion(Boolean(s.reduced_motion));
          if (s.language === 'en' || s.language === 'te' || s.language === 'hi') setLanguage(s.language);
          if (s.response_length === 'concise' || s.response_length === 'balanced' || s.response_length === 'detailed') {
            setResponseLength(s.response_length);
          }
        })
        .catch(() => {});
      refreshSavedColleges();
    },
    [refreshSavedColleges]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    }
    setAuthToken(null);
    setUser(null);
  }, []);

  const openAuthModal = useCallback((mode: 'login' | 'register' = 'login') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const openAiDrawer = useCallback((prompt?: string) => {
    if (prompt && prompt.trim()) {
      setAiDrawerPrompt(prompt.trim());
    }
    setAiDrawerOpen(true);
  }, []);

  const closeAiDrawer = useCallback(() => {
    setAiDrawerOpen(false);
  }, []);

  const clearAiDrawerPrompt = useCallback(() => {
    setAiDrawerPrompt(null);
  }, []);

  const toggleCompareCode = useCallback((code: string) => {
    const upper = code.toUpperCase();
    setCompareCodes((prev) => {
      if (prev.includes(upper)) return prev.filter((c) => c !== upper);
      if (prev.length >= 4) return [...prev.slice(1), upper];
      return [...prev, upper];
    });
  }, []);

  const toggleSaveCollege = useCallback(
    async (collegeId: number) => {
      const isSaved = savedCollegeIds.includes(collegeId);
      const nextIds = isSaved
        ? savedCollegeIds.filter((id) => id !== collegeId)
        : [...savedCollegeIds, collegeId];

      setSavedCollegeIds(nextIds);
      persistLocalSaved(nextIds);

      if (user) {
        try {
          if (isSaved) {
            await apiFetch(`/saved-colleges/${collegeId}`, { method: 'DELETE' });
          } else {
            await apiFetch('/saved-colleges', {
              method: 'POST',
              body: JSON.stringify({ college_id: collegeId }),
            });
          }
        } catch {
          // Keep optimistic local update even if network hiccups
        }
      }
    },
    [user, savedCollegeIds, persistLocalSaved]
  );

  const reorderSavedColleges = useCallback(
    (orderedIds: number[]) => {
      setSavedCollegeIds(orderedIds);
      persistLocalSaved(orderedIds);
    },
    [persistLocalSaved]
  );

  return (
    <PortalContext.Provider
      value={{
        user,
        setSession,
        logout,
        authModalOpen,
        openAuthModal,
        closeAuthModal,
        authModalMode,
        academicYear,
        setAcademicYear,
        language,
        setLanguage,
        theme,
        setTheme,
        toggleTheme,
        textSize,
        setTextSize,
        reducedMotion,
        setReducedMotion,
        responseLength,
        setResponseLength,
        studentContext,
        updateStudentContext,
        aiDrawerOpen,
        aiDrawerPrompt,
        openAiDrawer,
        closeAiDrawer,
        clearAiDrawerPrompt,
        compareCodes,
        toggleCompareCode,
        setCompareCodes,
        savedCollegeIds,
        refreshSavedColleges,
        toggleSaveCollege,
        reorderSavedColleges,
      }}
    >
      {children}
    </PortalContext.Provider>
  );
}

export function usePortal(): PortalContextValue {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used within PortalProvider');
  return ctx;
}

import React, { createContext, useContext, useEffect, useState } from 'react';
import { TRANSLATIONS, type LanguageCode } from '../translations';
import type { TranslationDict } from '../translations/en';

interface LanguageContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: TranslationDict;
  formatCurrency: (amount: number) => string;
  formatNumber: (value: number, maxFractionDigits?: number) => string;
  formatDate: (dateStr: string | Date) => string;
  localizedName: (item: { nameEn: string; nameTe?: string; nameHi?: string }) => string;
}

const STORAGE_KEY = 'farmgain_language';

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as LanguageCode | null;
      if (saved === 'en-IN' || saved === 'te-IN' || saved === 'hi-IN') {
        return saved;
      }
    } catch {
      // ignore storage access issues
    }
    return 'en-IN';
  });

  const setLanguage = (lang: LanguageCode) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat(language, {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(amount || 0);

  const formatNumber = (value: number, maxFractionDigits = 2) =>
    new Intl.NumberFormat(language, {
      maximumFractionDigits: maxFractionDigits,
    }).format(value || 0);

  const formatDate = (dateStr: string | Date) => {
    const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return new Intl.DateTimeFormat(language, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(d);
  };

  const localizedName = (item: { nameEn: string; nameTe?: string; nameHi?: string }) => {
    if (language === 'te-IN' && item.nameTe) return item.nameTe;
    if (language === 'hi-IN' && item.nameHi) return item.nameHi;
    return item.nameEn;
  };

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        t: TRANSLATIONS[language],
        formatCurrency,
        formatNumber,
        formatDate,
        localizedName,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}

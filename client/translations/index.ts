import { en, type TranslationDict } from './en';
import { te } from './te';
import { hi } from './hi';

export type LanguageCode = 'en-IN' | 'te-IN' | 'hi-IN';

export const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  'en-IN': en,
  'te-IN': te,
  'hi-IN': hi,
};

export const LANGUAGE_OPTIONS: Array<{ code: LanguageCode; label: string; nativeLabel: string }> = [
  { code: 'en-IN', label: 'English', nativeLabel: 'English' },
  { code: 'te-IN', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'hi-IN', label: 'Hindi', nativeLabel: 'हिन्दी' },
];

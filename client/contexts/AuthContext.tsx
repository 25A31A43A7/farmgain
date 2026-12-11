import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import { useLanguage } from './LanguageContext';
import type { LanguageCode } from '../translations';

export interface AuthUser {
  id: string;
  fullName: string;
  mobile: string;
  role: 'FARMER' | 'OPERATOR' | 'ADMIN';
  preferredLanguage: LanguageCode;
  isDemoAccount: boolean;
  farmerProfileId?: string;
  operatorProfileId?: string;
  operatorCentreId?: string;
  operatorCentreName?: string;
  adminProfileId?: string;
  farmerProfile?: {
    id: string;
    village: string;
    mandal: string;
    district: string;
    state: string;
    landholdingAcres?: number | null;
    vehicleType: string;
    vehicleNumber?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    verificationTier: string;
    preference?: {
      autoRescheduleEnabled: boolean;
      allowPreponement: boolean;
      allowPostponement: boolean;
      maxShiftHours: number;
      smsNotificationsEnabled: boolean;
      preferredBagWeightKg: number;
    } | null;
  } | null;
  operatorProfile?: {
    id: string;
    centreId: string;
    employeeCode: string;
    designation: string;
    centre?: { id: string; nameEn: string; nameTe: string; nameHi: string; district: string };
  } | null;
  adminProfile?: {
    id: string;
    district: string;
    department: string;
    employeeCode: string;
  } | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (mobile: string, password: string) => Promise<AuthUser>;
  register: (payload: Record<string, unknown>) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const { setLanguage } = useLanguage();

  const refreshUser = useCallback(async () => {
    try {
      const data = await api.get<{ user: AuthUser }>('/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (mobile: string, password: string) => {
    const res = await api.post<{ user: AuthUser }>('/auth/login', { mobile, password });
    await refreshUser();
    if (res.user.preferredLanguage) {
      // Only adopt user preference if user didn't already override or on explicit login
    }
    return res.user;
  };

  const register = async (payload: Record<string, unknown>) => {
    const res = await api.post<{ user: AuthUser }>('/auth/register', payload);
    if (res.user.preferredLanguage) {
      setLanguage(res.user.preferredLanguage);
    }
    await refreshUser();
    return res.user;
  };

  const logout = async () => {
    await api.post('/auth/logout', {});
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

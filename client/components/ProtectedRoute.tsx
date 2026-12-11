import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';

interface ProtectedRouteProps {
  allowedRoles: Array<'FARMER' | 'OPERATOR' | 'ADMIN'>;
  children: React.ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const { t } = useLanguage();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="rounded-xl border border-emerald-100 bg-white px-6 py-4 text-sm font-medium text-emerald-700 shadow-sm">
          {t.common.loading}
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    const fallback =
      user.role === 'ADMIN' ? '/admin' : user.role === 'OPERATOR' ? '/operator' : '/farmer';
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
}

import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AppLayout } from './layouts/AppLayout.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { AuditTrailPage } from './pages/AuditTrailPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { LandingAuthPage } from './pages/LandingAuthPage.tsx';
import { SecurityPermissionsPage } from './pages/SecurityPermissionsPage.tsx';
import { TransactionsPage } from './pages/TransactionsPage.tsx';
import { WorkflowCentrePage } from './pages/WorkflowCentrePage.tsx';

function ProtectedRoutes() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/" replace />;
  }
  return <AppLayout />;
}

function PublicLanding() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }
  return <LandingAuthPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<PublicLanding />} />
          <Route element={<ProtectedRoutes />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/workflow" element={<WorkflowCentrePage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/audit" element={<AuditTrailPage />} />
            <Route path="/security" element={<SecurityPermissionsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

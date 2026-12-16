import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { ToastProvider } from './context/ToastContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';

import LoginPage from './pages/LoginPage';
import OnboardingPage from './pages/OnboardingPage';
import DashboardPage from './pages/DashboardPage';
import MyMedicinesPage from './pages/MyMedicinesPage';
import AddMedicinePage from './pages/AddMedicinePage';
import ReminderSchedulePage from './pages/ReminderSchedulePage';
import NotificationsPage from './pages/NotificationsPage';
import DoseTrackingPage from './pages/DoseTrackingPage';
import AnalyticsPage from './pages/AnalyticsPage';
import RefillStockPage from './pages/RefillStockPage';
import CaregiverSupportPage from './pages/CaregiverSupportPage';
import CaregiverInvitePage from './pages/CaregiverInvitePage';
import AIAssistantPage from './pages/AIAssistantPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <DataProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/caregiver-invite/:token" element={<CaregiverInvitePage />} />
              <Route
                path="/onboarding"
                element={
                  <ProtectedRoute requireOnboarding={false}>
                    <OnboardingPage />
                  </ProtectedRoute>
                }
              />

              <Route
                element={
                  <ProtectedRoute>
                    <Layout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/medicines" element={<MyMedicinesPage />} />
                <Route path="/add-medicine" element={<AddMedicinePage />} />
                <Route path="/schedule" element={<ReminderSchedulePage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/doses" element={<DoseTrackingPage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/stock" element={<RefillStockPage />} />
                <Route path="/caregivers" element={<CaregiverSupportPage />} />
                <Route path="/assistant" element={<AIAssistantPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
        </DataProvider>
      </AuthProvider>
    </ToastProvider>
  );
}

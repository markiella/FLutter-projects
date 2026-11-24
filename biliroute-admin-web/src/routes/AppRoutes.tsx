import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute } from '../components/common/ProtectedRoute';
import { AdminLayout } from '../layouts/AdminLayout';

// Module Pages
import { LoginPage } from '../pages/LoginPage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { DashboardPage } from '../pages/DashboardPage';
import { DestinationsPage } from '../pages/DestinationsPage';
import { FieldSurveysPage } from '../pages/FieldSurveysPage';
import { RoutesPage } from '../pages/RoutesPage';
import { SeaLanesPage } from '../pages/SeaLanesPage';
import { RoadNetworkPage } from '../pages/RoadNetworkPage';
import { ProvidersPage } from '../pages/ProvidersPage';
import { StartingPointsPage } from '../pages/StartingPointsPage';
import { FaresPage } from '../pages/FaresPage';
import { SchedulesPage } from '../pages/SchedulesPage';
import { AdvisoriesPage } from '../pages/AdvisoriesPage';
import { EventsPage } from '../pages/EventsPage';
import { ReviewsPage } from '../pages/ReviewsPage';
import { RecommendationSettingsPage } from '../pages/RecommendationSettingsPage';
import { AuditLogsPage } from '../pages/AuditLogsPage';
import { StakeholdersPage } from '../pages/StakeholdersPage';
import { DestinationReviewPage } from '../pages/DestinationReviewPage';
import { NotificationsPage } from '../pages/NotificationsPage';
import { SupportContentPage } from '../pages/SupportContentPage';
import { IssueReportsPage } from '../pages/IssueReportsPage';
import { DataHealthPage } from '../pages/DataHealthPage';
import { NotFoundPage } from '../pages/NotFoundPage';

export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      {/* Public Login Route */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />

      {/* Protected Admin Shell Routes */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="destinations" element={<DestinationsPage />} />
        <Route path="field-surveys" element={<FieldSurveysPage />} />
        <Route path="routes" element={<RoutesPage />} />
        <Route path="sea-lanes" element={<SeaLanesPage />} />
        <Route path="road-network" element={<RoadNetworkPage />} />
        <Route path="providers" element={<ProvidersPage />} />
        <Route path="starting-points" element={<StartingPointsPage />} />
        <Route path="fares" element={<FaresPage />} />
        <Route path="schedules" element={<SchedulesPage />} />
        <Route path="advisories" element={<AdvisoriesPage />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="reviews" element={<ReviewsPage />} />
        <Route path="support-content" element={<SupportContentPage />} />
        <Route path="issue-reports" element={<IssueReportsPage />} />
        <Route path="recommendation-settings" element={<RecommendationSettingsPage />} />
        <Route path="data-health" element={<DataHealthPage />} />
        <Route path="audit-logs" element={<AuditLogsPage />} />
        <Route path="stakeholders" element={<StakeholdersPage />} />
        <Route path="destination-review" element={<DestinationReviewPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Standalone Fallback Route */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
};

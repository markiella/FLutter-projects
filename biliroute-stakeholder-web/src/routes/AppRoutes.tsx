import { Navigate, Route, Routes } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext.tsx';
import PortalLayout from '../layouts/PortalLayout.tsx';
import LoginPage from '../pages/LoginPage.tsx';
import SetPasswordPage from '../pages/SetPasswordPage.tsx';
import DashboardPage from '../pages/DashboardPage.tsx';
import MyDestinationPage from '../pages/MyDestinationPage.tsx';
import SubmissionsPage from '../pages/SubmissionsPage.tsx';
import AccountPage from '../pages/AccountPage.tsx';
import NotificationsPage from '../pages/NotificationsPage.tsx';
import { CreateDestinationPage, EditDestinationPage, ResubmitPage } from '../pages/SubmitPages.tsx';

// Route guards only improve UX. Authorization is enforced by the API on every request.
function Protected({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user || user.role !== 'stakeholder') return <Navigate to="/login" replace />;
  return <>{children}</>;
}

const NotFound = () => (
  <div className="card"><h1>Page not found</h1><p><Link to="/">Back to dashboard</Link></p></div>
);

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/set-password" element={<SetPasswordPage />} />
      <Route element={<Protected><PortalLayout /></Protected>}>
        <Route index element={<DashboardPage />} />
        <Route path="my-destination" element={<MyDestinationPage />} />
        <Route path="my-destination/edit" element={<EditDestinationPage />} />
        <Route path="my-destination/new" element={<CreateDestinationPage />} />
        <Route path="submissions" element={<SubmissionsPage />} />
        <Route path="submissions/:id/resubmit" element={<ResubmitPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

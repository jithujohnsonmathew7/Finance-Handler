import { Navigate, Route, HashRouter as Router, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { ApiLoader } from './components/ui';
import { InstituteShell } from './institute/InstituteState';
import { Audit } from './pages/Audit';
import { CreateInstitute } from './pages/CreateInstitute';
import { Dashboard } from './pages/Dashboard';
import { ExpenseDetail } from './pages/ExpenseDetail';
import { Expenses } from './pages/Expenses';
import { Institutes } from './pages/Institutes';
import { EditExpense } from './pages/EditExpense';
import { NewExpense } from './pages/NewExpense';
import { Notifications } from './pages/Notifications';
import { People } from './pages/People';
import { Profile } from './pages/Profile';
import { PublicHome } from './pages/PublicHome';
import { Reports } from './pages/Reports';
import { Settings } from './pages/Settings';
import { SignIn } from './pages/SignIn';

function Home() {
  const { user } = useAuth();
  if (!user) return <PublicHome />;
  const last = localStorage.getItem('fh.lastInstitute');
  if (last) return <Navigate to={`/i/${last}`} replace />;
  return <Navigate to="/institutes" replace />;
}

export function App() {
  return (
    <AuthProvider>
      <ApiLoader />
      <Router>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/institutes" element={<Institutes />} />
          <Route path="/institutes/new" element={<CreateInstitute />} />
          <Route path="/i/:instituteId" element={<InstituteShell />}>
            <Route index element={<Dashboard />} />
            <Route path="expenses" element={<Expenses />} />
            <Route path="expenses/new" element={<NewExpense />} />
            <Route path="expenses/:expenseId/edit" element={<EditExpense />} />
            <Route path="expenses/:expenseId" element={<ExpenseDetail />} />
            <Route path="reports" element={<Reports />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="people" element={<People />} />
            <Route path="audit" element={<Audit />} />
            <Route path="settings" element={<Settings />} />
            <Route path="profile" element={<Profile />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

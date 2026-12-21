import FeedbackPage from './pages/FeedbackPage';
import { Together } from './components/Together';
import { DeviceEngine } from './components/Devices';
import { NotificationStream } from './components/Notifications';
import { useTheme } from './hooks/useTheme';
import { VideoDock } from './components/VideoDock';
import React, { lazy, Suspense, useEffect } from 'react';
import SearchPage from './pages/SearchPage';
import { useNavigate, BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { startUploadManager, stopUploadManager } from './services/uploadManager';
import { AudioEngine } from './components/AudioEngine';
import { Layout } from './components/Layout';
import { ToastContainer } from './components/ui/ToastContainer';
import { DropZoneWrapper } from './components/DropZoneWrapper';
import ProtectedRoute from './components/ProtectedRoute';
import PublicRoute from './components/PublicRoute';
import EmailVerificationModal from './components/EmailVerificationModal';
import MainPage from './pages/MainPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import { PRIVACY_POLICY_PATH } from './constants/privacy';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import DashboardPage from './pages/DashboardPage';
import ProfileSettingsPage from './pages/ProfileSettingsPage';
import SharedDirListPage from './pages/SharedDirListPage';
import DirectoryPage from './pages/DirectoryPage';
import FileViewPage from './pages/FileViewPage';
import AudioWorkspacePage from './pages/AudioWorkspacePage';
import DocumentEditorPage from './pages/DocumentEditorPage';
import SharedSettingsPage from './pages/SharedSettingsPage';
import FolderSettingsPage from './pages/FolderSettingsPage';

import FavoritesPage from './pages/FavoritesPage';
import MyLinksPage from './pages/MyLinksPage';
import TrashPage from './pages/TrashPage';
import SharePage from './pages/SharePage';
import SharedDirectoryPage from './pages/SharedDirectoryPage';
import Error404Page from './pages/Error404Page';
import './styles.css';

const SubscriptionPage = lazy(() => import('./pages/SubscriptionPage'));
const AdminPage = lazy(() => import('./pages/admin/AdminPage'));

function SessionController() {
  const navigate = useNavigate();
  return <Together navigate={navigate} />;
}
const App: React.FC = () => {
  useTheme();
  const started = React.useRef(false);
  const hydrate = useAuthStore((state) => state.hydrate);
  const isHydrating = useAuthStore((state) => state.isHydrating);

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void hydrate();
    }
    const verified = (event: StorageEvent) => {
      const state = useAuthStore.getState();
      if (
        event.key === 'verifiedUser' &&
        event.newValue &&
        state.user &&
        !state.isActivated &&
        event.newValue === state.user.id
      )
        void hydrate();
    };
    window.addEventListener('storage', verified);
    return () => window.removeEventListener('storage', verified);
  }, [hydrate]);

  useEffect(() => {
    startUploadManager();
    return stopUploadManager;
  }, []);

  if (isHydrating) {
    return null;
  }

  return (
    <Router>
      <AudioEngine />
      <SessionController />
      <DeviceEngine />
      <VideoDock />
      <Routes>
        <Route
          path="/subscription"
          element={
            <Layout>
              <SubscriptionPage />
            </Layout>
          }
        />
        <Route
          path="/"
          element={
            <Layout>
              <MainPage />
            </Layout>
          }
        />
        <Route
          path="/feedback"
          element={
            <Layout>
              <FeedbackPage />
            </Layout>
          }
        />
        <Route
          path={PRIVACY_POLICY_PATH}
          element={
            <Layout>
              <PrivacyPolicyPage />
            </Layout>
          }
        />
        <Route path="/share/:token" element={<SharePage />} />
        <Route
          path="/share/dir/:token"
          element={
            <Layout>
              <SharedDirectoryPage />
            </Layout>
          }
        />
        {/* Подтверждение почты и сброс пароля — публичные, открываются по
            ссылке из письма. Не обёрнуты в PublicRoute, чтобы работать и для
            залогиненных, и для незалогиненных пользователей. */}
        <Route
          path="/verify-email/:token"
          element={
            <Layout>
              <VerifyEmailPage />
            </Layout>
          }
        />
        <Route
          path="/reset-password/:token"
          element={
            <Layout>
              <ResetPasswordPage />
            </Layout>
          }
        />

        <Route
          element={
            <PublicRoute>
              <Layout />
            </PublicRoute>
          }
        >
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Route>

        <Route
          path="/player"
          element={
            <Layout fillViewport>
              <AudioWorkspacePage />
            </Layout>
          }
        />

        <Route
          path="/files/:id/edit"
          element={
            <ProtectedRoute>
              <DocumentEditorPage />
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
          <Route
            path="/dashboard"
            element={
              <DropZoneWrapper>
                <DashboardPage />
              </DropZoneWrapper>
            }
          />
          <Route
            path="/directories/:id"
            element={
              <DropZoneWrapper>
                <DirectoryPage />
              </DropZoneWrapper>
            }
          />
          <Route
            path="/favorites"
            element={
              <DropZoneWrapper>
                <FavoritesPage />
              </DropZoneWrapper>
            }
          />

          <Route
            path="/admin"
            element={
              <Suspense fallback={<p role="status">Загрузка панели…</p>}>
                <AdminPage />
              </Suspense>
            }
          />
          <Route path="/settings" element={<ProfileSettingsPage />} />
          <Route path="/directories" element={<SharedDirListPage />} />
          <Route path="/directories/:id/settings" element={<FolderSettingsPage />} />
          <Route path="/files/:id" element={<FileViewPage />} />
          <Route path="/shared/:id/settings" element={<SharedSettingsPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/links" element={<MyLinksPage />} />
          <Route path="/invitations" element={<Navigate to="/directories" replace />} />
          <Route path="/trash" element={<TrashPage />} />
        </Route>

        <Route
          path="*"
          element={
            <Layout>
              <Error404Page />
            </Layout>
          }
        />
      </Routes>

      {/* Глобальный модал подтверждения почты. Рендерится поверх всего UI
          для аутентифицированных, но не активированных пользователей.
          Не-dismissable — блокирует взаимодействие с приложением до тех пор,
          пока пользователь не подтвердит почту (по ссылке из письма) или не
          выйдет из аккаунта. */}
      <EmailVerificationModal />
      <NotificationStream />
      <ToastContainer />
    </Router>
  );
};

export default App;

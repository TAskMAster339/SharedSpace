import { DashboardPlayerContext } from './dashboardPlayerContext';
import { useFileSession } from '../store/sessionPlayer';
import React, {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
} from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { DesktopAudioMiniPlayer, MobileAudioMiniPlayer } from './AudioMiniPlayer';
import { activeTheme } from '../utils/appearance';
import { WinterScene } from './WinterScene';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { ItemPropertiesProvider } from './ui/ItemProperties';
import { StorageUsageModal } from './ui/StorageUsageModal';
import { Footer } from './Footer';
import { MobileBottomNav } from './MobileBottomNav';
import { ScrollToTopButton } from './ScrollToTopButton';
import { useAuth } from '../hooks/useAuth';
import { cn } from '../utils/cn';
import { useAudioPlayback } from '../store/audioPlaybackStore';
import { UploadProgressModal } from './ui/UploadProgressModal';

interface LayoutProps {
  children?: React.ReactNode;
  fillViewport?: boolean;
}

const ReaderLayout = createContext<((active: boolean) => void) | null>(null);

export function useReaderLayout(active: boolean) {
  const setReader = useContext(ReaderLayout);
  useLayoutEffect(() => {
    if (!active || !setReader) return;
    setReader(true);
    return () => setReader(false);
  }, [active, setReader]);
}

export const Layout: React.FC<LayoutProps> = ({ children, fillViewport = false }) => {
  const [reader, setReader] = useState(false);
  const workspace = fillViewport || reader;
  const sidebarId = useId();
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('sharedspace-sidebar-collapsed') === 'true',
  );
  useEffect(() => {
    localStorage.setItem('sharedspace-sidebar-collapsed', String(collapsed));
  }, [collapsed]);
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  const theme = activeTheme(isAuthenticated ? user : null);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.appearance = theme;
    root.toggleAttribute('data-premium', theme === 'premium');
    return () => {
      delete root.dataset.appearance;
      root.removeAttribute('data-premium');
    };
  }, [theme]);
  const admin = location.pathname === '/admin';
  const showSidebar = isAuthenticated && !admin && !workspace;
  const isOnLandingPage = location.pathname === '/' || location.pathname === '/subscription';
  const audioTrack = useAudioPlayback((state) => state.track);
  const group = useFileSession(audioTrack?.id);
  const [embedded, setEmbedded] = useState(false);
  const dashboardPlayer =
    embedded &&
    location.pathname === '/dashboard' &&
    !!audioTrack &&
    !audioTrack.publicPath &&
    !group;
  const showMobileMiniPlayer =
    !dashboardPlayer &&
    !!audioTrack &&
    !(group && location.pathname === '/files/' + audioTrack.id) &&
    (isAuthenticated || !!audioTrack.publicPath);
  const showMiniPlayer =
    showMobileMiniPlayer &&
    (audioTrack.publicPath
      ? location.pathname + location.search !== audioTrack.publicPath
      : location.pathname !== `/files/${audioTrack.id}`);

  return (
    <div className={cn('bg-theme-primary flex flex-col', workspace ? 'h-dvh' : 'min-h-dvh')}>
      {theme === 'winter' && !workspace && <WinterScene />}
      {!reader && (
        <Header
          sidebar={
            showSidebar
              ? { id: sidebarId, collapsed, onToggle: () => setCollapsed((current) => !current) }
              : undefined
          }
        />
      )}

      <div className={cn('flex flex-1 relative', workspace && 'min-h-0')}>
        {showSidebar && (
          <div className="sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 md:block">
            <Sidebar id={sidebarId} collapsed={collapsed} />
          </div>
        )}

        <div className="flex-1 flex flex-col min-h-0 min-w-0">
          {user &&
            user.storage_used > user.storage_quota &&
            !workspace &&
            !admin &&
            location.pathname !== '/subscription' && (
              <a
                className="block p-3 text-center text-sm font-medium bg-theme-tertiary underline"
                href="/subscription"
              >
                Превышен лимит хранилища. Освободите место или продлите Premium
              </a>
            )}
          <div
            data-explorer-workspace
            className={cn(
              'flex-1 min-w-0 flex flex-col',
              workspace ? 'min-h-0 overflow-hidden' : 'overflow-x-clip',
            )}
          >
            <div
              className={cn(
                'self-center w-full flex-1 flex flex-col',
                workspace ? 'min-h-0' : !isOnLandingPage && !admin && 'max-w-6xl',
                admin && showMiniPlayer && 'mb-40',
                !workspace && !isOnLandingPage && 'p-4 sm:p-6',
              )}
            >
              <ReaderLayout.Provider value={setReader}>
                <DashboardPlayerContext.Provider value={setEmbedded}>
                  <ItemPropertiesProvider>
                    {children ? children : <Outlet />}
                  </ItemPropertiesProvider>
                </DashboardPlayerContext.Provider>
              </ReaderLayout.Provider>
            </div>
            {theme === 'winter' && !workspace && (
              <div aria-hidden="true" className="winter-postcard" />
            )}
          </div>
          {showMiniPlayer && !workspace && <DesktopAudioMiniPlayer />}
          {!workspace && (
            <Footer authenticated={isAuthenticated} hasMobilePlayer={showMobileMiniPlayer} />
          )}
        </div>
      </div>

      {!workspace && !dashboardPlayer && (!group || showMobileMiniPlayer) && (
        <MobileAudioMiniPlayer hasBottomNav={isAuthenticated} />
      )}
      {isAuthenticated && !workspace && <MobileBottomNav />}
      {isAuthenticated && !reader && <StorageUsageModal />}
      {isAuthenticated && <UploadProgressModal />}
      {!workspace && (
        <ScrollToTopButton
          hasBottomNav={isAuthenticated}
          hasMobilePlayer={!!audioTrack && (isAuthenticated || !!audioTrack.publicPath)}
        />
      )}
    </div>
  );
};

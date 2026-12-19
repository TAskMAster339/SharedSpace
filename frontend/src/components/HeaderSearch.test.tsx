import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Header } from './Header';
import { Footer } from './Footer';
let mockAuthenticated = true;
const mockLocation = { pathname: '/dashboard', search: '' };
beforeEach(() => {
  mockLocation.pathname = '/dashboard';
  mockAuthenticated = true;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
});
jest.mock(
  'react-router-dom',
  () => ({
    useNavigate: () => jest.fn(),
    useLocation: () => mockLocation,
    Link: ({
      to,
      children,
      ...rest
    }: { to: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
  }),
  { virtual: true },
);
jest.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    isAuthenticated: mockAuthenticated,
    user: { username: 'tester' },
    firstName: 'Test',
    lastName: 'User',
    logout: jest.fn(),
  }),
}));
jest.mock('../hooks/useTheme', () => ({
  useTheme: () => ({ theme: 'light', mode: 'light', setChoice: jest.fn() }),
}));
jest.mock('../store/authStore', () => ({
  useAuthStore: (selector: (state: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'token' }),
}));
jest.mock('./UserSearch', () => ({
  UserSearch: ({ mode, onDismiss }: { mode?: string; onDismiss?: () => void }) => (
    <input
      aria-label={mode === 'mobile' ? 'Мобильный поиск' : 'Поиск ПК'}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDismiss?.();
      }}
    />
  ),
}));
test.each(['f', 'а'])('Ctrl+F focuses desktop search with key %s', (key) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  const focus = jest.fn();
  window.addEventListener('sharedspace:focus-search', focus);
  render(<Header />);
  const event = new KeyboardEvent('keydown', {
    key,
    code: 'KeyF',
    ctrlKey: true,
    cancelable: true,
    bubbles: true,
  });
  fireEvent(document, event);
  expect(event.defaultPrevented).toBe(true);
  expect(focus).toHaveBeenCalledWith(expect.objectContaining({ detail: 'desktop' }));
  window.removeEventListener('sharedspace:focus-search', focus);
});
test('Cmd+F opens mobile search before requesting focus', async () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  const focus = jest.fn();
  window.addEventListener('sharedspace:focus-search', focus);
  render(<Header />);
  fireEvent.keyDown(document, { key: 'f', metaKey: true });
  expect(screen.getByRole('textbox', { name: 'Мобильный поиск' })).toBeVisible();
  await waitFor(() =>
    expect(focus).toHaveBeenCalledWith(expect.objectContaining({ detail: 'mobile' })),
  );
  window.removeEventListener('sharedspace:focus-search', focus);
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
});

test.each(['pointerDown', 'click'] as const)(
  'outside %s dismisses mobile search without blocking the page',
  (eventName) => {
    const action = jest.fn();
    render(
      <>
        <Header />
        <button
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            action();
          }}
        >
          Содержимое страницы
        </button>
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Поиск', exact: true }));
    expect(screen.getByRole('textbox', { name: 'Мобильный поиск' })).toBeVisible();
    fireEvent[eventName](screen.getByRole('button', { name: 'Содержимое страницы' }), {
      pointerType: 'touch',
    });
    expect(screen.queryByRole('textbox', { name: 'Мобильный поиск' })).not.toBeInTheDocument();
    expect(action).toHaveBeenCalledTimes(eventName === 'click' ? 1 : 0);
  },
);

test('Escape closes mobile search and returns focus to its trigger', () => {
  render(<Header />);
  const trigger = screen.getByRole('button', { name: 'Поиск', exact: true });
  fireEvent.click(trigger);
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Мобильный поиск' }), { key: 'Escape' });
  expect(screen.queryByRole('textbox', { name: 'Мобильный поиск' })).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

test('navigation dismisses mobile search', () => {
  const view = render(<Header />);
  fireEvent.click(screen.getByRole('button', { name: 'Поиск', exact: true }));
  expect(screen.getByRole('textbox', { name: 'Мобильный поиск' })).toBeVisible();
  mockLocation.pathname = '/search';
  view.rerender(<Header />);
  expect(screen.queryByRole('textbox', { name: 'Мобильный поиск' })).not.toBeInTheDocument();
});

test.each(['/', '/login', '/register', '/forgot-password', '/privacy'])(
  'guest navigation stays consistent on %s',
  (pathname) => {
    mockAuthenticated = false;
    mockLocation.pathname = pathname;
    render(
      <>
        <Header />
        <Footer authenticated={false} hasMobilePlayer={false} />
      </>,
    );
    expect(screen.getByRole('banner')).toHaveClass('guest-frame');
    expect(screen.getByRole('contentinfo')).toHaveClass('guest-frame');
    expect(screen.getByRole('link', { name: 'Регистрация' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Войти' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Вопросы' })).toHaveAttribute('href', '/#faq');
    expect(screen.getByRole('link', { name: 'Политика конфиденциальности' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    const logos = screen.getAllByRole('link', { name: 'SharedSpace' });
    expect(logos).toHaveLength(2);
    logos.forEach((link) => expect(link).toHaveAttribute('href', '/'));
  },
);
test('workspace keeps search and footer clearance for the mobile player', () => {
  render(
    <>
      <Header />
      <Footer authenticated hasMobilePlayer />
    </>,
  );
  expect(screen.getByRole('banner')).not.toHaveClass('guest-frame');
  expect(screen.getByRole('textbox', { name: 'Поиск ПК' })).toBeInTheDocument();
  expect(screen.getByRole('contentinfo')).not.toHaveClass('guest-frame');
  expect(screen.queryByRole('link', { name: 'Регистрация' })).not.toBeInTheDocument();
});

test('devices are available through the account menu without another header action', () => {
  render(<Header />);
  expect(screen.queryByLabelText('Устройства воспроизведения')).toBeNull();
  fireEvent.click(screen.getByLabelText('Меню аккаунта'));
  expect(screen.getByLabelText('Устройства воспроизведения')).toHaveTextContent('Устройства');
});

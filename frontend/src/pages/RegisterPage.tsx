import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Circle, Eye, EyeOff } from 'lucide-react';
import SEOHead from '../components/SEOHead';
import { useAuth } from '../hooks/useAuth';
import { ApiError } from '../api/client';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PRIVACY_POLICY_PATH } from '../constants/privacy';

const steps = [
  {
    label: 'Электронная почта',
    example: 'name@example.com',
    hint: 'Укажите действующую почту. На неё придёт письмо со ссылкой для подтверждения регистрации.',
    name: 'email',
  },
  {
    label: 'Имя пользователя',
    example: 'dmitry',
    hint: 'Это имя увидят те, с кем вы делитесь файлами.',
    name: 'username',
  },
  {
    label: 'Придумайте пароль',
    example: 'Введите пароль',
    hint: '',
    name: 'new-password',
  },
];
export function passwordRules(password: string) {
  const bytes = new Blob([password.trim()]).size;
  return [
    { label: 'Не менее 8 байт', ok: bytes >= 8 },
    { label: 'Не более 72 байт', ok: bytes > 0 && bytes <= 72 },
    { label: 'Заглавная буква', ok: /\p{Lu}/u.test(password) },
    { label: 'Строчная буква', ok: /\p{Ll}/u.test(password) },
    { label: 'Спецсимвол, например ! или #', ok: /[\p{P}\p{S}]/u.test(password) },
  ];
}
function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [values, setValues] = useState(['', '', '']);
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, username, password] = values.map((v) => v.trim());
  const rules = passwordRules(password);
  const current = steps[step];
  const last = step === 2;
  const complete = last && rules.every((rule) => rule.ok);
  const go = (index: number, message = '') => {
    setStep(index);
    setError(message);
    setVisible(false);
    navigator.vibrate?.(message ? 30 : 10);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (step === 0 && !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email))
      return go(0, 'Проверьте адрес электронной почты');
    if (step === 1 && !username) return go(1, 'Введите имя пользователя');
    if (!last) return go(step + 1);
    if (!complete) return go(2, 'Пароль соответствует не всем требованиям');
    if (!accepted) return go(2, 'Подтвердите ознакомление с политикой конфиденциальности');
    setBusy(true);
    setError('');
    try {
      await register({ email, username, password, firstName: '', lastName: '' });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Не удалось зарегистрироваться. Попробуйте ещё раз.';
      go(
        /email|почт/i.test(message) ? 0 : /username|имя пользователя/i.test(message) ? 1 : 2,
        message,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 py-6">
      <SEOHead title="Регистрация" description="Создайте аккаунт SharedSpace" />
      <Card className="w-full max-w-md">
        <h1 className="mb-6 text-center text-xl font-semibold text-theme-primary">Регистрация</h1>
        <form onSubmit={submit} noValidate className="space-y-4">
          <div
            key={step}
            className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
          >
            <label htmlFor={current.name} className="block mb-2 font-medium text-theme-primary">
              {current.label}
            </label>
            <div className="relative">
              <input
                autoFocus
                maxLength={step === 1 ? 50 : undefined}
                required
                id={current.name}
                name={current.name}
                autoComplete={current.name}
                type={last && !visible ? 'password' : step === 0 ? 'email' : 'text'}
                placeholder={current.example}
                value={values[step]}
                disabled={busy}
                onChange={(e) => {
                  setValues(values.map((v, i) => (i === step ? e.target.value : v)));
                  setError('');
                }}
                aria-invalid={!!error}
                aria-describedby="hint register-error"
                className="w-full rounded-theme border border-theme bg-theme-primary py-3 pl-3 pr-12 text-theme-primary focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 aria-invalid:border-danger"
              />
              {last && (
                <button
                  type="button"
                  className="absolute right-0 inset-y-0 px-3 text-theme-secondary"
                  aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              )}
            </div>
            <p
              id="register-error"
              role="alert"
              className="mt-2 rounded-theme border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger empty:hidden"
            >
              {error}
            </p>
            <p id="hint" className="empty:hidden mt-2 text-sm text-theme-secondary">
              {current.hint}
            </p>
          </div>
          {last && (
            <>
              <ul className="space-y-1 text-sm">
                {rules.map(({ ok, label }) => (
                  <li key={label} className="flex items-center gap-2 text-theme-secondary">
                    {ok ? (
                      <Check size={16} className="text-[var(--success)]" aria-label="Выполнено" />
                    ) : (
                      <Circle size={14} aria-label="Не выполнено" />
                    )}
                    {label}
                  </li>
                ))}
              </ul>
              <label className="flex items-start gap-2 text-sm text-theme-secondary">
                <input
                  type="checkbox"
                  className="mt-1 accent-brand"
                  checked={accepted}
                  onChange={(e) => {
                    setAccepted(e.target.checked);
                    setError('');
                  }}
                />
                <span>
                  Я ознакомился с{' '}
                  <Link
                    className="text-brand underline"
                    target="_blank"
                    rel="noopener noreferrer"
                    to={PRIVACY_POLICY_PATH}
                  >
                    политикой конфиденциальности
                  </Link>
                </span>
              </label>
            </>
          )}
          <div className="flex flex-col gap-2">
            {' '}
            <Button type="submit" className="w-full motion-safe:active:scale-95" disabled={busy}>
              {busy ? 'Создаём аккаунт…' : last ? 'Зарегистрироваться' : 'Далее'}
            </Button>
            {step > 0 && (
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => go(step - 1)}
              >
                Назад
              </Button>
            )}
          </div>
        </form>
      </Card>
      <Card className="w-full max-w-md py-3">
        <ol aria-label="Ход регистрации" className="flex justify-center items-center">
          {steps.map(({ label }, i) => {
            const done = i < step || (i === 2 && complete);
            return (
              <li
                key={label}
                aria-current={i === step ? 'step' : undefined}
                className="flex items-center"
              >
                {i > 0 && <span className="w-10 h-px bg-theme-hover" />}
                <button
                  type="button"
                  disabled={busy || i >= step}
                  aria-label={
                    i < step ? 'Вернуться на шаг «' + label + '»' : 'Шаг ' + (i + 1) + ' · ' + label
                  }
                  onClick={() => go(i)}
                  className={
                    'relative grid h-6 w-6 place-items-center rounded-full border-2 transition-colors after:absolute after:-inset-2 enabled:hover:ring-4 enabled:hover:ring-brand/20 focus-visible:outline-brand ' +
                    (done
                      ? 'bg-[var(--success)] border-[var(--success)] text-white'
                      : i === step
                        ? 'border-brand'
                        : 'border-theme')
                  }
                >
                  <span className="sr-only">
                    {label}
                    {done ? ', выполнено' : ''}
                  </span>
                  {done && <Check size={16} />}
                </button>
              </li>
            );
          })}
        </ol>

        <p className="mt-3 text-center text-sm text-theme-secondary">
          Уже есть аккаунт?{' '}
          <Link to="/login" className="text-brand">
            Войти
          </Link>
        </p>
      </Card>
    </div>
  );
}
export default RegisterPage;

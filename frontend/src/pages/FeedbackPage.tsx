import React, { useState } from 'react';
import { apiRequest } from '../api/client';
import { categories } from '../api/feedback';
import { useAuthStore } from '../store/authStore';
import { Button } from '../components/ui/Button';

const field =
  'mt-1.5 block w-full rounded-theme border border-theme bg-theme-primary px-3 py-2.5 text-base font-normal focus:outline-brand';
export default function FeedbackPage() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.accessToken);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [id, setId] = useState<number>();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const body = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      setId(
        (
          await apiRequest<{ id: number }>('/feedback', {
            method: 'POST',
            token: token ?? undefined,
            body: JSON.stringify(body),
          })
        ).id,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить обращение');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mx-auto my-4 w-full max-w-2xl text-theme-primary">
      <h1 className="text-2xl font-semibold">Обратная связь</h1>
      {id ? (
        <div role="status" className="mt-6 space-y-4">
          <h2 className="text-xl">Обращение №{id} принято</h2>
          <p>Спасибо! Если нам понадобятся подробности, мы напишем вам на почту.</p>
          <Button onClick={() => setId(undefined)}>Новое обращение</Button>
        </div>
      ) : (
        <>
          <p className="mt-2 text-theme-secondary">
            Расскажите о проблеме, задайте вопрос или предложите улучшение.
          </p>
          <form
            onSubmit={submit}
            className="mt-6 grid gap-5 rounded-theme border border-theme bg-theme-secondary p-5 text-sm font-medium sm:grid-cols-2 sm:p-7"
          >
            <label>
              Имя (необязательно)
              <input
                className={field}
                name="name"
                autoComplete="name"
                defaultValue={user?.first_name || user?.username}
                maxLength={100}
              />
            </label>
            <label>
              Почта для ответа
              <input
                className={field}
                required
                name="email"
                type="email"
                autoComplete="email"
                defaultValue={user?.email}
                maxLength={254}
              />
            </label>
            <label className="sm:col-span-2">
              Категория
              <select className={field} required name="category" defaultValue="">
                <option disabled value="">
                  Выберите категорию
                </option>
                {Object.entries(categories).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="sm:col-span-2">
              Тема
              <input className={field} name="subject" required maxLength={160} pattern=".*\S.*" />
            </label>
            <label className="sm:col-span-2">
              Сообщение
              <textarea
                className={field}
                rows={6}
                name="message"
                required
                maxLength={3000}
                placeholder="Что произошло и какого результата вы ожидали?"
              />
            </label>
            <p className="font-normal text-theme-secondary sm:col-span-2">
              Не указывайте пароли и коды доступа. На указанную почту придёт номер обращения.
            </p>
            {error && (
              <p role="alert" className="text-danger sm:col-span-2">
                {error}
              </p>
            )}
            <Button type="submit" className="justify-self-start" disabled={busy}>
              {busy ? 'Отправляем…' : 'Отправить обращение'}
            </Button>
          </form>
        </>
      )}
    </section>
  );
}

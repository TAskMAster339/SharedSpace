import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Plus, Play, Music2, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Plans, Subscription, rubles, usePlanData } from '../api/subscriptions';
import { useAuthStore } from '../store/authStore';
import { useStorageUsageStore } from '../store/storageUsageStore';
import { formatFileSize } from '../utils/format';
import SEOHead from '../components/SEOHead';
import './subscription.css';

function Albums() {
  const [count, setCount] = useState(8);
  return (
    <div className="premium-albums">
      <label htmlFor="album-count">
        Альбомы по 5 ГБ <strong>{count} из 20</strong>
      </label>
      <input
        id="album-count"
        type="range"
        min="1"
        max="20"
        value={count}
        onChange={(e) => setCount(Number(e.target.value))}
      />
      <div className="premium-roll" aria-hidden="true">
        {Array.from({ length: 20 }, (_, i) => (
          <img
            key={i}
            className={i < count ? 'filled' : ''}
            src={'/demo/' + ['pass', 'lake', 'forest', 'dawn'][i % 4] + '.jpg'}
            alt=""
          />
        ))}
      </div>
      <p aria-live="polite">
        {count === 1
          ? 'Один альбом поместится на бесплатном тарифе.'
          : count * 5 + ' ГБ из 100 ГБ · на бесплатном поместится один альбом.'}
      </p>
    </div>
  );
}

function Price({
  plans,
  annual = false,
}: {
  plans: ReturnType<typeof usePlanData<Plans>>;
  annual?: boolean;
}) {
  if (plans.failed)
    return (
      <button className="underline" onClick={plans.retry}>
        Загрузить цену ещё раз
      </button>
    );
  return (
    <span>
      {plans.data
        ? rubles(plans.data.monthly_price * (annual ? 12 : 1)) + (annual ? ' в год' : ' в месяц')
        : 'Загружаем цену…'}
    </span>
  );
}

export function PremiumTeaser() {
  const plans = usePlanData<Plans>('/plans');
  return (
    <section className="premium-teaser" id="plans">
      <div className="lp-wrap premium-split">
        <div>
          <strong>SharedSpace Premium</strong>
          <h2>Алтай — только начало</h2>
          <p>На 100 ГБ поместится двадцать таких путешествий, если на каждое уходит по 5 ГБ.</p>
          <p>
            <Price plans={plans} />
          </p>
          <Link className="premium-button" to="/subscription">
            Сравнить тарифы <ArrowRight size={19} />
          </Link>
        </div>
        <Albums />
      </div>
    </section>
  );
}

function AccountUsage({ sub }: { sub: Subscription }) {
  const open = useStorageUsageStore((s) => s.open);
  const over = sub.used_bytes - sub.quota_bytes;
  return (
    <section className="premium-usage">
      <strong>
        {sub.role === 'premium'
          ? 'Premium' +
            (sub.expires_at
              ? ' до ' + new Date(sub.expires_at).toLocaleString('ru-RU')
              : ' бессрочно')
          : sub.role === 'admin'
            ? 'Администратор'
            : sub.expires_at
              ? 'Срок Premium истёк'
              : 'Бесплатный тариф'}
      </strong>
      <p>
        Занято {formatFileSize(sub.used_bytes)} из {formatFileSize(sub.quota_bytes)}.
      </p>
      {sub.role === 'common' && sub.quota_bytes < 100 * 1024 ** 3 && (
        <p>
          С Premium останется {formatFileSize(Math.max(0, 100 * 1024 ** 3 - sub.used_bytes))}{' '}
          свободного места.
        </p>
      )}
      {over > 0 && (
        <p role="alert">
          Файлы сохранены. Для новых загрузок освободите {formatFileSize(over)} или продлите
          подписку. Корзина тоже занимает место.
        </p>
      )}
      <button onClick={open} className="underline">
        Управление хранилищем
      </button>
    </section>
  );
}

export default function SubscriptionPage() {
  const plans = usePlanData<Plans>('/plans');
  const token = useAuthStore((s) => s.accessToken);
  const account = usePlanData<Subscription>('/users/me/subscription', token || null);
  const [annual, setAnnual] = useState(false);
  const [choice, setChoice] = useState('');
  const current = account.data?.role;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <main className="premium-page">
      <SEOHead
        canonical="https://shared-space.ru/subscription"
        title="SharedSpace Premium"
        description="100 ГБ для фото, видео и документов. Выберите тариф SharedSpace и сравните возможности."
      />
      <section className="premium-hero">
        <div className="premium-inner premium-split">
          <div>
            <strong>SharedSpace Premium</strong>
            <h1>В 20 раз больше места для ваших историй</h1>
            <p>
              Сохраните всю поездку — от первого снимка до последнего видео. Делитесь целым альбомом
              по одной ссылке.
            </p>
            <b>
              100 ГБ · <Price plans={plans} />
            </b>
            <a className="premium-button" href="#compare">
              Выбрать тариф <ArrowRight size={20} />
            </a>
          </div>
          <div className="premium-art" aria-hidden="true">
            <img src="/demo/forest.jpg" alt="" />
            <img src="/demo/lake.jpg" alt="" />
            <div>
              <img src="/demo/pass.jpg" alt="" />
              <Play fill="white" />
              <span>Алтай · 04:32</span>
            </div>
            <b>
              <Music2 />
              На рассвете
            </b>
            <b>
              <FileText />
              Маршрут.pdf
            </b>
          </div>
        </div>
      </section>
      <div className="premium-inner">
        {account.data ? (
          <AccountUsage sub={account.data} />
        ) : account.failed ? (
          <button onClick={account.retry}>Повторить загрузку подписки</button>
        ) : (
          token && <p role="status">Проверяем подписку…</p>
        )}
        <section className="premium-split premium-story">
          <div>
            <h2>Сколько поездок поместится?</h2>
            <p>
              Передвигайте ползунок и смотрите, сколько места займут ваши альбомы. Приглашайте
              друзей в общие папки, чтобы собрать снимки со всех камер.
            </p>
          </div>
          <Albums />
        </section>
        <section id="compare">
          <h2>Выберите свой тариф</h2>
          <div className="premium-period">
            {['Месяц', 'Год'].map((label, i) => (
              <button
                key={label}
                aria-pressed={annual === !!i}
                onClick={() => {
                  setAnnual(!!i);
                  setChoice('');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="premium-options">
            {['Бесплатный', 'Premium'].map((label, i) => {
              const active = current === (i ? 'premium' : 'common');
              return (
                <article key={label}>
                  <h3>{label}</h3>
                  <div>{i ? <Price plans={plans} annual={annual} /> : '0 ₽'}</div>
                  <ul>
                    {(i
                      ? ['100 ГБ для файлов', '50 общих папок', '1 000 ссылок']
                      : ['5 ГБ для файлов', '5 общих папок', '100 ссылок']
                    ).map((item) => (
                      <li key={item}>
                        <Check size={18} />
                        {item}
                      </li>
                    ))}
                  </ul>
                  {!token && !i ? (
                    <Link className="premium-button" to="/register">
                      Начать бесплатно
                    </Link>
                  ) : (
                    <button
                      className="premium-button"
                      disabled={
                        active ||
                        !!(i && !plans.data) ||
                        current === 'admin' ||
                        !!(token && !account.data)
                      }
                      aria-pressed={choice === label}
                      onClick={() => setChoice(label)}
                    >
                      {active
                        ? 'Текущий тариф'
                        : current === 'admin'
                          ? 'Аккаунт администратора'
                          : choice === label
                            ? 'Выбрано'
                            : 'Выбрать ' + label}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
          <p role="status">
            {choice === 'Premium'
              ? 'Вы выбрали Premium на ' +
                (annual ? 'год' : 'месяц') +
                '. Оплата пока недоступна. Тариф не изменился.'
              : choice
                ? 'Бесплатный тариф вернётся после окончания Premium. Файлы сохранятся.'
                : 'Покупка пока недоступна. Выбор тарифа не меняет подписку.'}
          </p>
        </section>
        <section className="premium-faq">
          <h2>Частые вопросы</h2>
          {[
            [
              'Что будет с файлами после окончания Premium?',
              'Все файлы останутся доступны для просмотра, скачивания и удаления. При превышении лимита загрузки, создание папок, копирование, перемещение и восстановление приостановятся. Очистите корзину или продлите Premium.',
            ],
            [
              'Что произойдёт с общими папками и ссылками?',
              'Прежние ссылки и права участников сохранятся. Новые ссылки и общие папки можно создавать в пределах каждого лимита. Место занимает только ваш контент.',
            ],
            [
              'Можно продлить подписку заранее?',
              'Да. Новый срок прибавится к оставшимся дням. После перерыва он начнётся в момент подключения.',
            ],
            [
              'Как подключить Premium?',
              'Пока доступ выдаёт администратор. Цена указана для ознакомления. Деньги не списываются и не начисляются.',
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus />
              </summary>
              <p>{a}</p>
            </details>
          ))}
          <a className="premium-button" href="#compare">
            К выбору тарифа <ArrowRight size={18} />
          </a>
        </section>
      </div>
    </main>
  );
}

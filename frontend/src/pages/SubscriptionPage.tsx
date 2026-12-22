import React, { useLayoutEffect, useState } from 'react';
import { ArrowRight, Plus, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Plans, Subscription, rubles, usePlanData } from '../api/subscriptions';
import { StorageUsage } from '../api/users';
import { useAuthStore } from '../store/authStore';
import { useStorageUsageStore } from '../store/storageUsageStore';
import { formatFileSize } from '../utils/format';
import SEOHead from '../components/SEOHead';
import { amount, media, PremiumChart } from './PremiumChart';
import './subscription.css';

type Result<T> = ReturnType<typeof usePlanData<T>>;
function Hero({ plans, teaser = false }: { plans: Result<Plans>; teaser?: boolean }) {
  const { data, failed, retry } = plans;
  const Head = teaser ? 'h2' : 'h1';
  return (
    <section
      className={'premium-scene' + (teaser ? ' is-teaser' : '')}
      style={
        {
          '--scene-image': teaser ? 'url(/demo/pass.jpg)' : 'url(/demo/lake.jpg)',
        } as React.CSSProperties
      }
      id={teaser ? 'plans' : undefined}
    >
      <div className="premium-frame">
        <div className="premium-copy">
          <Head>
            {teaser ? 'Возьмите с собой весь архив' : 'Вся поездка.'}
            {!teaser && (
              <>
                <br />
                <em>В оригинале.</em>
              </>
            )}
          </Head>
          {data ? (
            <>
              <p>
                Сохраните видео в 4K, сотни снимков и плейлист, который слушали в дороге.{' '}
                {data.storage_gb > 5 && (
                  <>
                    С Premium места в{' '}
                    <b>
                      {amount(data.storage_gb / 5)}{' '}
                      {['few', 'other'].includes(
                        new Intl.PluralRules('ru-RU').select(data.storage_gb / 5),
                      )
                        ? 'раза'
                        : 'раз'}
                    </b>{' '}
                    больше.
                  </>
                )}
              </p>
              <div className="premium-offer">
                <strong>{amount(data.storage_gb)} ГБ</strong>
                <span>{rubles(data.monthly_price)} в месяц</span>
              </div>
            </>
          ) : failed ? (
            <button className="underline" onClick={retry}>
              Загрузить цену ещё раз
            </button>
          ) : (
            <p role="status">Загружаем условия…</p>
          )}
          {teaser ? (
            <Link className="premium-button" to="/subscription">
              Сравнить тарифы <ArrowRight />
            </Link>
          ) : (
            <a className="premium-button" href="#compare">
              Выбрать тариф <ArrowRight />
            </a>
          )}
        </div>
        {data && <PremiumChart limit={data.storage_gb} />}
      </div>
    </section>
  );
}

export function PremiumTeaser() {
  const plans = usePlanData<Plans>('/plans');
  return <Hero plans={plans} teaser />;
}

function PersonalUsage({ sub, plans, token }: { sub: Subscription; plans?: Plans; token: string }) {
  const open = useStorageUsageStore((s) => s.open);
  const usage = usePlanData<StorageUsage>('/users/me/storage', token);
  const groups = [
    ...media,
    { key: 'other', name: 'Прочее', color: '#a7abbb' },
    { key: 'trash', name: 'Корзина', color: '#e96879' },
  ].map((item) => ({
    ...item,
    bytes:
      item.key === 'trash'
        ? (usage.data?.trash_bytes ?? 0)
        : (usage.data?.type_bytes?.[item.key] ?? 0),
  }));
  const allocated = groups.reduce((sum, g) => sum + g.bytes, 0);
  const over = sub.used_bytes - sub.quota_bytes;
  const premiumBytes = plans ? plans.storage_gb * 1024 ** 3 : 0;
  const [highlight, setHighlight] = useState('');
  return (
    <section className="premium-personal">
      <div>
        <h2>Ваши файлы</h2>
        <p>
          {sub.role === 'premium'
            ? sub.expires_at
              ? 'Premium до ' + new Date(sub.expires_at).toLocaleString('ru-RU')
              : 'Premium бессрочно'
            : sub.role === 'admin'
              ? 'Premium · Администратор'
              : sub.expires_at
                ? 'Срок Premium истёк'
                : 'Бесплатный тариф'}
        </p>
        <button onClick={open}>
          Управление хранилищем <ChevronRight size={17} />
        </button>
      </div>
      <div>
        <strong>
          Занято {formatFileSize(sub.used_bytes)} из {formatFileSize(sub.quota_bytes)}
        </strong>
        {usage.data ? (
          <>
            <p className="personal-caption">
              {allocated ? 'Как распределено занятое место' : 'Файлов пока нет'}
            </p>
            <div className="personal-meter">
              {groups
                .filter((g) => g.bytes > 0)
                .map((g) => (
                  <button
                    type="button"
                    key={g.key}
                    style={{
                      background: g.color,
                      width: (g.bytes / Math.max(1, allocated)) * 100 + '%',
                    }}
                    aria-label={g.name + ' · ' + formatFileSize(g.bytes)}
                    onPointerEnter={() => setHighlight(g.key)}
                    onPointerLeave={() => setHighlight('')}
                    onFocus={() => setHighlight(g.key)}
                    onBlur={() => setHighlight('')}
                    onClick={() => setHighlight(g.key)}
                  />
                ))}
            </div>
            <dl>
              {groups.map((g) => (
                <div key={g.key} data-active={highlight === g.key}>
                  <dt>
                    <i style={{ background: g.color }} />
                    {g.name}
                  </dt>
                  <dd>{formatFileSize(g.bytes)}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : usage.failed ? (
          <button onClick={usage.retry}>Повторить загрузку разбивки</button>
        ) : (
          <p>Загружаем разбивку…</p>
        )}
        {over > 0 && (
          <p role="alert">
            Файлы сохранены. Для новых загрузок освободите {formatFileSize(over)}. Корзина тоже
            занимает место.
          </p>
        )}
        {sub.role === 'common' && premiumBytes > sub.quota_bytes && (
          <p>
            С Premium останется {formatFileSize(Math.max(0, premiumBytes - sub.used_bytes))}{' '}
            свободного места.
          </p>
        )}
      </div>
    </section>
  );
}

function Comparison({
  plan,
  account,
  token,
}: {
  plan: Plans;
  account: Result<Subscription>;
  token: string | null;
}) {
  const [annual, setAnnual] = useState(false);
  const [choice, setChoice] = useState('');
  const current = account.data?.role;
  const period = annual ? 'год' : 'месяц';
  const rows = [
    ['Хранилище', '5 ГБ', amount(plan.storage_gb) + ' ГБ'],
    ['Общие папки', '5', amount(plan.shared_dirs_quota)],
    ['Ссылки', '100', amount(plan.share_links_quota)],
  ];
  return (
    <section id="compare">
      <div className="premium-heading">
        <h2>Выберите тариф</h2>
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
      </div>
      <table>
        <thead>
          <tr>
            <td />
            <th scope="col">Бесплатный</th>
            <th scope="col">Premium</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, free, paid]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{free}</td>
              <td>{paid}</td>
            </tr>
          ))}
          <tr className="premium-rate">
            <th scope="row">Цена</th>
            <td>0 ₽</td>
            <td>
              {rubles(plan.monthly_price * (annual ? 12 : 1))} в {period}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="premium-actions">
        <p role="status">
          {choice === 'Premium'
            ? 'Вы выбрали Premium на ' + period + '. Оплата пока недоступна. Тариф не изменился.'
            : choice
              ? 'Бесплатный тариф вернётся после окончания Premium. Файлы сохранятся.'
              : 'Оплата пока недоступна. Выбор тарифа не меняет подписку.'}
        </p>
        {!token ? (
          <Link to="/register">Начать бесплатно</Link>
        ) : (
          <button
            disabled={current !== 'premium' || !account.data?.expires_at}
            onClick={() => setChoice('Бесплатный')}
          >
            {current === 'common' ? 'Текущий тариф' : 'Бесплатный'}
          </button>
        )}
        <button
          className="premium-button"
          disabled={current === 'premium' || current === 'admin' || !!(token && !account.data)}
          aria-pressed={choice === 'Premium'}
          onClick={() => setChoice('Premium')}
        >
          {current === 'premium'
            ? 'Текущий тариф'
            : current === 'admin'
              ? 'Premium · Администратор'
              : choice === 'Premium'
                ? 'Выбрано'
                : 'Выбрать Premium'}
        </button>
      </div>
    </section>
  );
}

export default function SubscriptionPage() {
  useLayoutEffect(() => {
    if (!window.location.hash) window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);
  const plans = usePlanData<Plans>('/plans');
  const token = useAuthStore((s) => s.accessToken);
  const account = usePlanData<Subscription>('/users/me/subscription', token || null);
  return (
    <main className="premium-page">
      <SEOHead
        canonical="https://shared-space.ru/subscription"
        title="SharedSpace Premium"
        description="Сравните объём хранилища и доступные лимиты SharedSpace. Посмотрите, сколько места останется для ваших фото и видео."
      />
      <Hero plans={plans} />
      <div className="premium-inner">
        {account.data && token ? (
          <PersonalUsage sub={account.data} plans={plans.data} token={token} />
        ) : account.failed ? (
          <button onClick={account.retry}>Повторить загрузку подписки</button>
        ) : (
          token && <p role="status">Проверяем подписку…</p>
        )}
        {plans.data ? (
          <Comparison plan={plans.data} account={account} token={token} />
        ) : (
          <div id="compare">
            {plans.failed ? (
              <button onClick={plans.retry}>Повторить загрузку тарифов</button>
            ) : (
              'Загружаем тарифы…'
            )}
          </div>
        )}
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

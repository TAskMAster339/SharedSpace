import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Cloud,
  CloudUpload,
  Eye,
  Film,
  Images,
  Link2,
  Music,
  PanelLeft,
  Pause,
  Play,
  Plus,
  Share2,
  UserRoundCheck,
  Users,
  X,
} from 'lucide-react';
import { PhotoViewer } from '../components/ui/PhotoGallery';
import SEOHead from '../components/SEOHead';
import { useToastStore } from '../hooks/useToast';
import { pauseTrack, toggleTrack, useAudioPlayback } from '../store/audioPlaybackStore';
import { ConversionDemo, CollaborationDemo } from './LandingDemos';
import { PremiumTeaser } from './SubscriptionPage';
import './landing.css';

const photos = [
  { src: '/demo/lake.jpg', name: 'Озеро', alt: 'Домик на берегу горного озера' },
  { src: '/demo/pass.jpg', name: 'Перевал', alt: 'Горная долина в лучах солнца' },
  { src: '/demo/forest.jpg', name: 'Лес', alt: 'Река среди хвойного леса' },
];
const track = {
  id: 'demo-dawn',
  name: 'На рассвете',
  src: '/demo/dawn.mp3',
  cover: '/demo/dawn.jpg',
  publicPath: '/#features',
  collection: 'Демо SharedSpace',
};
const questions: [string, React.ReactNode][] = [
  [
    'Сколько места я получу бесплатно?',
    'Для новых аккаунтов доступно 5 ГБ. В боковом меню хранилища видно, сколько места осталось.',
  ],
  [
    'Кто имеет доступ к моим файлам?',
    'Личные файлы видите вы. Публичную ссылку может открыть любой, кому её перешлют. В общей папке доступ зависит от прав участника.',
  ],
  [
    'Кому принадлежат мои файлы?',
    'Права на ваши материалы остаются у вас. SharedSpace на них не претендует.',
  ],
  [
    'Где посмотреть исходный код SharedSpace?',
    <>
      Исходный код доступен на <a href="https://github.com/TAskMAster339/SharedSpace">GitHub</a>.
      Проект распространяется по лицензии{' '}
      <a href="https://github.com/TAskMAster339/SharedSpace/blob/main/LICENSE">
        PolyForm Noncommercial 1.0.0
      </a>
      . Она разрешает использование в некоммерческих целях.
    </>,
  ],
  [
    'Нужно ли получателю регистрироваться?',
    'Для публичной ссылки аккаунт не нужен. Если вы ограничили доступ зарегистрированными пользователями, получателю потребуется войти.',
  ],
  [
    'Какие файлы можно просматривать?',
    'Фотографии и PDF открываются прямо на странице. Музыку и видео можно воспроизводить в форматах, которые поддерживает ваш браузер.',
  ],
  [
    'Можно ли пользоваться SharedSpace с телефона?',
    'Да. Откройте сайт в мобильном браузере, чтобы загружать файлы, смотреть фотографии и делиться ссылками.',
  ],
];
const steps = [
  {
    Icon: UserRoundCheck,
    title: 'Создайте аккаунт',
    text: 'Укажите почту, выберите имя пользователя и пароль. Подтвердите почту по ссылке из письма.',
  },
  {
    Icon: CloudUpload,
    title: 'Загрузите файлы',
    text: 'Выберите файлы на устройстве или перетащите их в папку.',
  },
  {
    Icon: Link2,
    title: 'Поделитесь ссылкой',
    text: 'Нажмите «Поделиться», настройте доступ и отправьте ссылку друзьям.',
  },
];
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function scrollToPart(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth' });
}

function Sharing({ openAlbum }: { openAlbum: () => void }) {
  const [invite, setInvite] = useState(false);
  const [edit, setEdit] = useState(false);
  const [sent, setSent] = useState(false);
  const [manual, setManual] = useState(false);
  const url = window.location.origin + '/#demo-album';
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setManual(false);
      useToastStore.getState().showToast('Ссылка на демоальбом скопирована');
    } catch {
      setManual(true);
    } finally {
      setSent(true);
    }
  }
  return (
    <section className="lp-access" id="access">
      <div className="lp-wrap lp-split">
        <div>
          <h2>Кому открыть доступ?</h2>
          <p>
            Отправьте ссылку на альбом, видео или музыку. Чтобы собрать файлы вместе, пригласите
            друзей в общую папку.
          </p>
        </div>
        <div className="lp-share">
          <div className="lp-window">
            <div className="lp-tabs">
              {[Link2, Users].map((Icon, j) => (
                <button key={j} aria-pressed={invite === !!j} onClick={() => setInvite(!!j)}>
                  <Icon size={18} />
                  {j ? 'По приглашению' : 'По ссылке'}
                </button>
              ))}
            </div>
            <div className="lp-panels">
              <div className="lp-role" aria-hidden={!invite}>
                <div className="lp-line">
                  <span className="lp-avatar" aria-hidden="true">
                    А
                  </span>
                  Анна
                  <select
                    aria-label="Права Анны"
                    value={edit ? 'edit' : 'view'}
                    onChange={(e) => setEdit(e.target.value === 'edit')}
                  >
                    <option value="view">Просмотр</option>
                    <option value="edit">Добавление файлов</option>
                  </select>
                </div>
                <div className="lp-line lp-shared-files" aria-live="polite">
                  <div className="lp-stack">
                    {photos.slice(0, edit ? 3 : 2).map((item) => (
                      <img key={item.src} src={item.src} alt="" />
                    ))}
                  </div>
                  {edit ? <>Анна добавила Лес.jpg</> : <>Анна может смотреть файлы</>}
                </div>
              </div>
              <div aria-hidden={invite}>
                <div className="lp-line">
                  <Eye size={18} />
                  Просмотр без регистрации
                </div>
                <button className="lp-primary" data-copied={sent && !manual} onClick={copy}>
                  {sent && !manual ? (
                    <>
                      <Check />
                      Скопировано
                    </>
                  ) : (
                    <>
                      <Link2 />
                      Скопировать ссылку
                    </>
                  )}
                </button>
                {manual && (
                  <input
                    aria-label="Скопируйте ссылку вручную"
                    readOnly
                    value={url}
                    onFocus={(e) => e.target.select()}
                  />
                )}
              </div>
            </div>
          </div>
          {sent && (
            <button aria-hidden={invite} className="lp-receiver lp-window" onClick={openAlbum}>
              <img alt="" src={photos[0].src} />
              <span>
                Как видит получатель<b>Алтай · 3 фото</b>
              </span>
              <ChevronRight />
            </button>
          )}
          <small>Демонстрация на примере папки «Алтай»</small>
        </div>
      </div>
    </section>
  );
}

type Preview = number | 'video';
function VideoDialog({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const unregister = useToastStore.getState().registerDialog(el);
    return () => {
      unregister();
      el.close();
    };
  }, []);
  return (
    <dialog
      className="lp-view"
      aria-label="Видео"
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <button className="lp-close" aria-label="Закрыть" onClick={close}>
        <X />
      </button>
      {failed ? (
        <p>Не удалось загрузить видео. Попробуйте открыть его ещё раз.</p>
      ) : (
        <video
          aria-label="Демонстрационный ролик"
          playsInline
          controls
          autoPlay
          onPlay={pauseTrack}
          onError={() => setFailed(true)}
        >
          <Sources />
        </video>
      )}
    </dialog>
  );
}
function Sources() {
  return (
    <>
      <source src="/demo/flower.webm" type="video/webm" />
      <source src="/demo/flower.mp4" type="video/mp4" />
    </>
  );
}
function MovieCard({ open }: { open: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const audioPlaying = useAudioPlayback((state) => state.playing);
  useEffect(() => {
    if (audioPlaying && ref.current && !ref.current.paused) stop();
  }, [audioPlaying]);
  function stop() {
    const el = ref.current!;
    el.pause();
    el.currentTime = 0;
    el.hidden = true;
  }
  return (
    <button
      className="lp-tile lp-film"
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse' || reduced() || useAudioPlayback.getState().playing) return;
        const el = ref.current!;
        void el.play().catch(() => {
          el.hidden = true;
        });
      }}
      onPointerLeave={stop}
      onBlur={stop}
      onClick={() => {
        stop();
        open();
      }}
    >
      <img src={photos[0].src} alt="" />
      <video
        ref={ref}
        hidden
        muted
        playsInline
        preload="none"
        onPlaying={(e) => {
          if (!e.currentTarget.paused) e.currentTarget.hidden = false;
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          el.parentElement?.style.setProperty(
            '--played',
            String(el.currentTime / el.duration || 0),
          );
        }}
        onEnded={stop}
      >
        <Sources />
      </video>
      <Play className="lp-play" />
      <span>
        Лето в горах<small>00:05</small>
      </span>
    </button>
  );
}

export default function MainPage() {
  const { hash } = useLocation();
  const [preview, setPreview] = useState<Preview | null>(null);
  const playing = useAudioPlayback((s) => s.track?.id === track.id && s.playing);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (hash === '#demo-album') setPreview(0);
    else if (hash) scrollToPart(hash.slice(1));
  }, [hash]);
  useEffect(() => {
    if (!window.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('lp-visible');
            observer.unobserve(entry.target);
          }
        }),
      { threshold: 0.12 },
    );
    root.current?.querySelectorAll('.lp-reveal').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  function video() {
    pauseTrack();
    setPreview('video');
  }
  const music = () => toggleTrack(track);
  return (
    <main className="landing" ref={root}>
      <SEOHead
        title="Облачное хранилище"
        description="5 ГБ бесплатно для фото, видео, музыки и документов. Делитесь папками по ссылке и приглашайте друзей в SharedSpace."
      />
      <section
        className="lp-hero"
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' && !reduced()) {
            e.currentTarget.style.setProperty(
              '--drift',
              (e.clientX / window.innerWidth - 0.5) * 24 + 'px',
            );
          }
        }}
      >
        <div className="lp-wrap lp-split">
          <div className="lp-copy">
            <div>
              <Cloud />5 ГБ бесплатно
            </div>
            <h1>
              <span>Храните файлы.</span> <span>Делитесь целой</span> <span>папкой.</span>
            </h1>
            <p>SharedSpace — облачное хранилище для фото, видео, музыки и документов.</p>
            <Link className="lp-primary" to="/register">
              Начать бесплатно <ArrowRight />
            </Link>
          </div>
          <div className="lp-stage">
            <div className="lp-orbit" />
            <div className="lp-window lp-folder">
              <div className="lp-crumb">
                <PanelLeft size={17} />
                Личное хранилище
                <ChevronRight size={16} />
                Алтай
              </div>
              <div className="lp-files">
                <div>
                  <b>Алтай</b>
                  <button onClick={() => scrollToPart('access')}>
                    <Share2 size={15} />
                    Поделиться
                  </button>
                </div>
                <div className="lp-thumbs">
                  {photos.map((photo, j) => (
                    <button key={photo.name} onClick={() => setPreview(j)}>
                      <img alt="" src={photo.src} />
                      {photo.name}.jpg
                    </button>
                  ))}
                </div>
                <button onClick={video}>
                  <Film size={19} />
                  Поход.mp4<small>1,1 МБ</small>
                </button>
                <button onClick={music}>
                  <Music size={19} />
                  Рассвет.mp3<small>336 КБ</small>
                </button>
              </div>
            </div>
            <button className="lp-window lp-ready" onClick={() => scrollToPart('access')}>
              <Link2 />
              <span>
                Ссылка на папку готова<small>Доступна всем, у кого есть ссылка</small>
              </span>
              <CircleCheck size={18} />
            </button>
          </div>
        </div>
        <button className="lp-next" onClick={() => scrollToPart('features')}>
          Смотреть дальше <ChevronDown size={20} />
        </button>
      </section>
      <section className="lp-wrap lp-block lp-reveal" id="features">
        <h2>Фото, видео и музыка</h2>
        <p>Делитесь альбомами и плейлистами одной ссылкой.</p>
        <div className="lp-gallery">
          <button className="lp-tile lp-album" onClick={() => setPreview(2)}>
            {photos.map((p) => (
              <img key={p.src} alt="" src={p.src} />
            ))}
            <span>
              <Images size={19} />В лесу<small>3 фото</small>
            </span>
          </button>
          <MovieCard open={video} />
          <button className="lp-tile lp-track" aria-pressed={playing} onClick={music}>
            <img src={track.cover} alt="" />
            <span className="lp-wave">
              {Array.from({ length: 37 }, (_, j) => (
                <i
                  key={j}
                  style={{
                    height: 12 + Math.abs(Math.sin(j * 3.7) * Math.sin(j * 0.21)) * 84 + '%',
                    animationDelay: -j * 0.17 + 's',
                  }}
                />
              ))}
            </span>
            <span>
              {playing ? <Pause size={18} /> : <Music size={18} />}На рассвете<small>00:24</small>
            </span>
          </button>
        </div>
      </section>
      <ConversionDemo />
      <Sharing openAlbum={() => setPreview(0)} />
      <CollaborationDemo />
      <section className="lp-wrap lp-block lp-reveal" id="how-it-works">
        <h2>Как начать</h2>
        <div className="lp-steps">
          {steps.map(({ Icon, title, text }) => (
            <div key={title}>
              <Icon size={40} />
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>
      <PremiumTeaser />
      <section className="lp-wrap lp-block lp-reveal" id="faq">
        <h2>Частые вопросы</h2>
        {questions.map(([q, a]) => (
          <details key={q}>
            <summary>
              {q}
              <Plus size={19} />
            </summary>
            <p>{a}</p>
          </details>
        ))}
        <Link className="lp-primary" to="/register">
          Получить 5 ГБ бесплатно <ArrowRight />
        </Link>
      </section>
      {preview === 'video' && <VideoDialog close={() => setPreview(null)} />}
      {typeof preview === 'number' && (
        <PhotoViewer
          photo={{
            id: photos[preview].src,
            url: photos[preview].src,
            filename: photos[preview].alt,
          }}
          index={preview}
          total={photos.length}
          canNavigate
          onStep={(offset) => setPreview((preview + offset + photos.length) % photos.length)}
          onClose={() => setPreview(null)}
        />
      )}
    </main>
  );
}

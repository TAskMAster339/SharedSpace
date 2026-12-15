import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Film,
  Images,
  Music,
  RefreshCw,
  FileText,
  Sheet,
  Presentation,
  MousePointer2,
  Repeat2,
} from 'lucide-react';
import { ALLOWED_CONVERT_BY_EXTENSION } from '../constants/convertFormats';
import './landingDemos.css';

const samples = [
  {
    title: 'Фото',
    icon: Images,
    file: 'Озеро',
    ext: 'jpg',
    target: 'webp',
    image: '/demo/lake.jpg',
  },
  { title: 'Видео', icon: Film, file: 'Поход', ext: 'mp4', target: 'gif', image: '/demo/pass.jpg' },
  {
    title: 'Аудио',
    icon: Music,
    file: 'Рассвет',
    ext: 'wav',
    target: 'mp3',
    image: '/demo/dawn.jpg',
  },
];

const documents = [
  { title: 'Текст', icon: FileText, file: 'Маршрут.docx' },
  { title: 'Таблица', icon: Sheet, file: 'Бюджет.xlsx' },
  { title: 'Слайды', icon: Presentation, file: 'Алтай.pptx' },
];

function Choices({
  choices,
  selected,
  change,
  label,
}: {
  choices: { title: string; icon: typeof Images }[];
  selected: number;
  change: (n: number) => void;
  label: string;
}) {
  return (
    <div className="demo-options" role="group" aria-label={label}>
      {choices.map(({ title, icon: Icon }, i) => (
        <button key={title} aria-pressed={selected === i} onClick={() => change(i)}>
          <Icon size={18} />
          {title}
        </button>
      ))}
    </div>
  );
}

function Converter({ sample }: { sample: (typeof samples)[number] }) {
  const [source, setSource] = useState(sample.ext);
  const [format, setFormat] = useState(sample.target);
  const [phase, setPhase] = useState<'ready' | 'busy' | 'done'>('ready');
  const busy = phase === 'busy';
  const done = phase === 'done';
  const complete = React.useCallback(() => {
    const targets = ALLOWED_CONVERT_BY_EXTENSION[format];
    setSource(format);
    setFormat(targets.includes(source) ? source : targets[0]);
    setPhase('done');
  }, [source, format]);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(complete, 1200);
    return () => clearTimeout(timer);
  }, [busy, complete]);
  return (
    <div className="lp-window demo-convert">
      <div className="demo-file">
        <img src={sample.image} alt="" loading="lazy" />
        <div className="demo-filename" data-new={done} role="status" aria-atomic="true">
          <small>
            {done ? (
              <>
                <Check size={16} />
                Новый файл
              </>
            ) : (
              'Исходный файл'
            )}
          </small>
          <strong>
            {sample.file}.{source}
          </strong>
        </div>
        <ArrowRight aria-hidden="true" />
        <label>
          Формат
          <select
            value={format}
            onChange={(event) => {
              setPhase('ready');
              setFormat(event.target.value);
            }}
          >
            {ALLOWED_CONVERT_BY_EXTENSION[source].map((ext) => (
              <option key={ext} value={ext}>
                {ext.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="demo-path" data-phase={phase}>
        <span />
      </div>
      <div className="demo-output">
        {busy ? (
          'Меняем формат…'
        ) : (
          <>
            {done ? 'Далее' : 'Пример'} · {source.toUpperCase()} → {format.toUpperCase()}
          </>
        )}
      </div>
      <button
        className="lp-primary"
        disabled={busy}
        onClick={() =>
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
            ? complete()
            : setPhase('busy')
        }
      >
        <Repeat2 size={20} />
        Конвертировать
      </button>
    </div>
  );
}

export function ConversionDemo() {
  const [index, setIndex] = useState(0);
  return (
    <section className="lp-wrap lp-split demo-section" aria-labelledby="convert-title">
      <div className="demo-intro">
        <h2 id="convert-title">Меняйте формат прямо в облаке</h2>
        <p>
          Превратите короткий ролик в GIF, подготовьте фото для сайта или сохраните запись в MP3.
          Результат можно скачать или оставить в хранилище.
        </p>
        <Choices choices={samples} selected={index} change={setIndex} label="Тип файла" />
      </div>
      <Converter key={index} sample={samples[index]} />
    </section>
  );
}

function Edit({ second = false, children }: { second?: boolean; children: React.ReactNode }) {
  return (
    <span className={second ? 'demo-edit second' : 'demo-edit'}>
      <span>{children}</span>
      <b aria-hidden="true">
        <MousePointer2 size={18} fill="currentColor" />
        {second ? 'Анна' : 'Вы'}
      </b>
    </span>
  );
}

function OfficePage({ index }: { index: number }) {
  if (index === 1)
    return (
      <table className="demo-sheet">
        <thead>
          <tr>
            <th>Расходы</th>
            <th>Сумма</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Билеты</td>
            <td>
              <Edit>8 000 ₽</Edit>
            </td>
          </tr>
          <tr>
            <td>Ночлег</td>
            <td>
              <Edit second>4 000 ₽</Edit>
            </td>
          </tr>
          <tr>
            <th>Итого</th>
            <th>12 000 ₽</th>
          </tr>
        </tbody>
      </table>
    );
  if (index === 2)
    return (
      <div
        className="demo-slide"
        style={{
          backgroundImage: 'linear-gradient(90deg, #061629d9, #06162911),url(/demo/pass.jpg)',
        }}
      >
        <strong>
          <Edit>Алтай</Edit>
        </strong>
        <Edit second>Июль · 7 дней</Edit>
      </div>
    );
  return (
    <div className="demo-doc">
      <strong>Поездка на Алтай</strong>
      <div>
        День 1 · <Edit>Встреча в аэропорту</Edit>
      </div>
      <div>
        День 2 · <Edit second>Поход к озеру</Edit>
      </div>
    </div>
  );
}

export function CollaborationDemo() {
  const [index, setIndex] = useState(0);
  const [replay, setReplay] = useState(0);
  const { file, icon: Icon } = documents[index];
  return (
    <section className="lp-wrap lp-split demo-section lp-reveal" aria-labelledby="office-title">
      <div className="demo-intro">
        <h2 id="office-title">Работайте вместе в одном файле</h2>
        <p>
          Откройте общий документ, таблицу или презентацию в браузере. До пяти человек могут вносить
          правки одновременно и видеть изменения друг друга.
        </p>
        <Choices choices={documents} selected={index} change={setIndex} label="Тип документа" />
      </div>
      <div className="lp-window demo-office">
        <div className="demo-bar">
          <Icon size={20} />
          <strong aria-live="polite">{file}</strong>
          <span>Вы</span>
          <span>А</span>
        </div>
        <div className="demo-canvas" key={index + '-' + replay}>
          <OfficePage index={index} />
        </div>
        <div className="demo-bar">
          <small>Пример совместной работы</small>
          <button onClick={() => setReplay((n) => n + 1)}>
            <RefreshCw size={15} />
            Повторить
          </button>
        </div>
      </div>
    </section>
  );
}

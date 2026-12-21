import React, { useLayoutEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

export const media = [
  { key: 'video', name: 'Видео', part: 50, color: '#619bff' },
  { key: 'image', name: 'Фото', part: 30, color: '#3bdaca' },
  { key: 'audio', name: 'Музыка', part: 12, color: '#ffa95f' },
  { key: 'document', name: 'Документы', part: 8, color: '#d5b3ff' },
];
export const amount = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const gb = (n: number) => amount(n) + ' ГБ';

function useCapacity(limit: number) {
  const region = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(limit);
  const [play, setPlay] = useState(0);
  useLayoutEffect(() => {
    const node = region.current;
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!node || !window.IntersectionObserver || motion?.matches) {
      setShown(limit);
      return;
    }
    let frame = 0;
    setShown(5);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const start = performance.now() + 650;
        const tick = (now: number) => {
          const t = Math.max(0, Math.min(1, (now - start) / 1450));
          setShown(5 + (limit - 5) * (1 - (1 - t) ** 4));
          if (t < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.25 },
    );
    observer.observe(node);
    const finish = () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      setShown(limit);
    };
    motion?.addEventListener?.('change', finish);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion?.removeEventListener?.('change', finish);
    };
  }, [limit, play]);
  return { region, shown, replay: () => setPlay((p) => p + 1) };
}

export function PremiumChart({ limit }: { limit: number }) {
  const { region, shown, replay } = useCapacity(limit);
  const [selected, select] = useState<number | null>(null);
  const active = selected === null ? null : media[selected];
  return (
    <figure
      className="capacity"
      ref={region}
      aria-label={'Сравнение 5 ГБ и ' + gb(limit)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') select(null);
      }}
    >
      <div
        className="capacity-plot"
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') select(null);
        }}
      >
        {[5, shown].map((value, index) => (
          <div className="capacity-track" key={index}>
            <div
              className="capacity-stack"
              data-plan={index ? 'premium' : 'free'}
              style={
                {
                  height: (value / limit) * 100 + '%',
                  '--cap-size': Math.min(14, (value / limit) * 50) + 'px',
                } as React.CSSProperties
              }
            >
              <strong aria-hidden="true">
                {active ? (
                  <>
                    <small>{active.name}</small>
                    {gb(((index ? limit : 5) * active.part) / 100)}
                  </>
                ) : (
                  gb(Math.round(value))
                )}
              </strong>
              {media.map(({ key, name, part, color }, i) => (
                <button
                  type="button"
                  key={key}
                  aria-label={
                    (index ? 'Premium' : 'Бесплатный') +
                    ', ' +
                    name +
                    ' · ' +
                    gb(((index ? limit : 5) * part) / 100)
                  }
                  tabIndex={-1}
                  data-muted={active && i !== selected ? 'true' : undefined}
                  style={{ height: part + '%', backgroundColor: color }}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') select(i);
                  }}
                  onFocus={() => select(i)}
                  onClick={() => select(i)}
                />
              ))}
            </div>
            <span>{index ? 'Premium' : 'Бесплатный'}</span>
          </div>
        ))}
      </div>
      <div
        className="capacity-keys"
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') select(null);
        }}
      >
        {media.map(({ key, name, color, part }, i) => (
          <button
            type="button"
            key={key}
            aria-pressed={i === selected}
            aria-label={name + ', ' + gb((5 * part) / 100) + ' и ' + gb((limit * part) / 100)}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') select(i);
            }}
            onFocus={() => select(i)}
            onBlur={() => select(null)}
            onClick={() => select(i)}
          >
            <i style={{ background: color }} />
            {name}
          </button>
        ))}
      </div>
      <figcaption>
        <span aria-live="polite">
          {active ? (
            <>
              {active.name} · {gb((5 * active.part) / 100)} →{' '}
              <b>{gb((limit * active.part) / 100)}</b>
            </>
          ) : (
            'Пример заполнения · выберите тип файлов'
          )}
        </span>
        <button
          type="button"
          aria-label="Повторить анимацию"
          title="Повторить анимацию"
          onClick={() => {
            select(null);
            replay();
          }}
        >
          <RotateCcw size={17} />
        </button>
      </figcaption>
    </figure>
  );
}

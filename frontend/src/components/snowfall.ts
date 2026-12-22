const margin = 44;
const height = 128;

export function snowGrains(width: number, depth: number, impact: number) {
  const count = Math.min(110, Math.max(15, Math.ceil(width * 0.55)));
  const wind = Math.random() * 24 - 12;
  return Array.from({ length: count }, (_, i) => {
    const position = (i + Math.random()) / count;
    const dust = i % 3 !== 0;
    const radius = dust ? 0.7 + Math.random() * 1.3 : 2 + Math.random() * 2.2;
    const distance = position - impact;
    const speed = dust ? 0.36 + Math.random() * 0.35 : 0.75 + Math.random() * 0.45;
    return {
      x: margin + width * position,
      y: 12 + depth * (0.25 + Math.random() * 0.58),
      radius: Math.min(radius, depth * 0.42),
      delay: Math.abs(distance) * 0.17 + Math.random() * 0.09,
      vx: wind + distance * 32 + (Math.random() - 0.5) * (dust ? 84 : 38),
      vy: Math.random() * 30 - (dust ? 32 : 9),
      gravity: 700 * speed,
      duration: (0.36 + Math.random() * 0.15) / Math.sqrt(speed),
      dust,
    };
  });
}

export function grainPosition(grain: ReturnType<typeof snowGrains>[number], elapsed: number) {
  const time = Math.max(0, elapsed - grain.delay);
  const progress = Math.min(1, time / grain.duration);
  return {
    x: grain.x + grain.vx * time,
    y: grain.y + grain.vy * time + (grain.gravity * time * time) / 2,
    opacity: 1 - progress ** 2,
    radius: grain.radius * (1 - 0.65 * progress ** 2),
  };
}

export function snowBursts() {
  const active = new Map<HTMLCanvasElement, (now: number) => boolean>();
  let frame = 0;
  function paint(now: number) {
    active.forEach((draw, canvas) => {
      if (!canvas.isConnected || !draw(now)) {
        canvas.remove();
        active.delete(canvas);
      }
    });
    frame = active.size ? requestAnimationFrame(paint) : 0;
  }
  function release(element: Element, pointer?: number) {
    if (active.size >= 48) return;
    const rect = element.getBoundingClientRect();
    if (
      !rect.width ||
      rect.top < -height ||
      rect.top > window.innerHeight ||
      rect.right < 0 ||
      rect.left > window.innerWidth
    )
      return;
    const cap = getComputedStyle(element, '::before');
    const depth = parseFloat(cap.height) * Number(cap.opacity);
    if (!(depth > 0.8)) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const capWidth = parseFloat(cap.width) || rect.width;
    const left = rect.left + (parseFloat(cap.left) || 0);
    const width = capWidth + margin * 2;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.ceil(width * scale);
    canvas.height = height * scale;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'snow-burst';
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    canvas.style.left = left - margin + 'px';
    canvas.style.top = rect.top + parseFloat(cap.top) - 12 + parseFloat(cap.height) - depth + 'px';
    ctx.scale(scale, scale);
    const impact =
      pointer === undefined ? Math.random() : Math.max(0, Math.min(1, (pointer - left) / capWidth));
    const grains = snowGrains(capWidth, depth, impact);
    const start = performance.now();
    const light = !document.documentElement.classList.contains('dark');
    const host = element.closest('dialog[open]') ?? document.body;
    host.appendChild(canvas);
    active.set(canvas, (now) => {
      const elapsed = (now - start) / 1000;
      ctx.clearRect(0, 0, width, height);
      let visible = false;
      for (const grain of grains) {
        const { x, y, radius, opacity } = grainPosition(grain, elapsed);
        if (!opacity) continue;
        visible = true;
        ctx.globalAlpha = opacity * (grain.dust ? 0.82 : 1);
        ctx.fillStyle = grain.dust ? (light ? '#7aa7da' : '#deefff') : '#b7d5f3';
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        if (!grain.dust) {
          ctx.fillStyle = '#f8fcff';
          ctx.beginPath();
          ctx.ellipse(
            x - radius * 0.1,
            y - radius * 0.23,
            radius * 0.92,
            radius * 0.77,
            grain.vx * elapsed * 0.12,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
      return visible;
    });
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    active.forEach((_, canvas) => canvas.remove());
    active.clear();
  }
  return { release, reset };
}

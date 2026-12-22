/// <reference types="jest" />
import { grainPosition, snowGrains } from './snowfall';

test('снег осыпается от места удара с задержкой и исчезает', () => {
  const grains = snowGrains(180, 14, 0);
  expect(grains.length).toBeGreaterThan(30);
  expect(grains[0].delay).toBeLessThan(grains[grains.length - 1].delay);
  expect(grains.some((g) => g.dust)).toBe(true);
  expect(grains.some((g) => !g.dust)).toBe(true);
  for (const grain of grains) {
    const start = grainPosition(grain, 0);
    const mid = grainPosition(grain, grain.delay + grain.duration / 2);
    const end = grainPosition(grain, 1.3);
    expect(start.opacity).toBe(1);
    expect(mid.opacity).toBeLessThan(start.opacity);
    expect(end.opacity).toBe(0);
    expect(end.y).toBeGreaterThan(start.y);
    expect(end.radius).toBeLessThan(mid.radius);
  }
});

test('широкие элементы не создают неограниченное число частиц', () => {
  expect(snowGrains(4096, 12, 0.5)).toHaveLength(110);
});

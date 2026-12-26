// One clock. Scroll integration must finish before pose updates and drawing.
type Tick = (time: number) => void;
const phases = { scroll: new Set<Tick>(), pose: new Set<Tick>(), draw: new Set<Tick>() };
let raf = 0;

function tick(time: number) {
  for (const fn of phases.scroll) fn(time);
  for (const fn of phases.pose) fn(time);
  for (const fn of phases.draw) fn(time);
  if (raf) raf = requestAnimationFrame(tick);
}

function sync() {
  cancelAnimationFrame(raf);
  raf = document.hidden ? 0 : requestAnimationFrame(tick);
}

export function onFrame(fn: Tick, phase: keyof typeof phases = 'draw') {
  const empty = () => !phases.scroll.size && !phases.pose.size && !phases.draw.size;
  if (empty()) {
    document.addEventListener('visibilitychange', sync);
    sync();
  }
  phases[phase].add(fn);
  return () => {
    phases[phase].delete(fn);
    if (empty()) {
      cancelAnimationFrame(raf);
      raf = 0;
      document.removeEventListener('visibilitychange', sync);
    }
  };
}

interface Section {
  top: number;
  span: number;
  viewport: number;
  hold: number;
}

/** u = indice de section + fraction. Aucun accès au DOM pendant l'interpolation. */
export function progress(y: number, chapters: readonly Section[]) {
  for (let i = chapters.length - 1; i >= 0; i--) {
    const { top, span, viewport, hold } = chapters[i];
    if (y < top && i > 0) continue;
    const offset = Math.max(0, y - top);
    if (offset <= span) return i + hold * offset / span;
    return i + hold + (1 - hold) * Math.min(1, (offset - span) / viewport);
  }
  return 0;
}

export function measureChapters(config: readonly { id: string; hold: number }[]) {
  return config.map(({ id, hold }) => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Section absente : ${id}`);
    const viewport = el.firstElementChild?.clientHeight || window.innerHeight || 1;
    return { el, hold, top: el.offsetTop, span: Math.max(1, el.offsetHeight - viewport), viewport };
  });
}

export function observeScroll(
  config: readonly { id: string; hold: number }[],
  update: (y: number, u: number, end: number, sections: ReturnType<typeof measureChapters>) => void,
) {
  let sections = measureChapters(config);
  let pending = 0;
  const read = () => {
    pending = 0;
    const y = window.scrollY;
    const last = sections.at(-1);
    const end = last ? last.top + last.span + last.viewport : Infinity;
    update(y, progress(y, sections), end, sections);
  };
  const schedule = () => {
    if (!pending) pending = requestAnimationFrame(read);
  };
  const resize = () => {
    sections = measureChapters(config);
    schedule();
  };
  read();
  const observer = new ResizeObserver(resize);
  sections.forEach(({ el }) => observer.observe(el));
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", resize);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(pending);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", resize);
  };
}

import { useEffect, useRef } from 'react';
import { Headphones, CreditCard, Download } from 'lucide-react';
import '../fx.css';

const still = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.dataset.motion === 'minimal';

/** Scroll progress, card spotlight, button ripple and section reveal. */
export function StoreFX() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
    };
    const onMove = (e: PointerEvent) => {
      const card = (e.target as Element).closest?.('.pro-card') as HTMLElement | null;
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    const onDown = (e: PointerEvent) => {
      const btn = (e.target as Element).closest?.('.pro-btn-primary,.pro-btn-secondary,.pro-btn-rose');
      if (!btn || still()) return;
      const r = btn.getBoundingClientRect();
      const dot = document.createElement('span');
      dot.className = 'fx-ripple';
      dot.style.left = `${e.clientX - r.left}px`;
      dot.style.top = `${e.clientY - r.top}px`;
      btn.appendChild(dot);
      setTimeout(() => dot.remove(), 650);
    };
    // Animates on entry only, so content is never left hidden.
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        if (still()) return;
        en.target.animate(
          [{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }],
          { duration: 700, easing: 'cubic-bezier(0.16,1,0.3,1)' },
        );
      });
    }, { threshold: 0.05 });
    document.querySelectorAll('main section ~ section').forEach((s) => io.observe(s));

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerdown', onDown);
    onScroll();
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerdown', onDown);
    };
  }, []);

  return <div ref={bar} className="fx-progress no-print" aria-hidden="true" />;
}

const steps = [
  { icon: Headphones, title: '1. Listen', text: 'Preview the beats and pick the one that fits your song.' },
  { icon: CreditCard, title: '2. License', text: 'Choose your license and pay with PayPal.' },
  { icon: Download, title: '3. Download', text: 'Get your files and license, then start recording.' },
];

/** Waveform graphic and a three-step buying guide, shown under the hero. */
export function WaveAndSteps() {
  return (
    <section className="max-w-[1280px] mx-auto px-5 md:px-8 py-10 space-y-8">
      <div className="fx-wave" aria-hidden="true">
        {Array.from({ length: 64 }, (_, i) => (
          <i key={i} style={{ height: `${25 + Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23)) * 75}%`, animationDelay: `${-(i % 16) * 0.1}s` }} />
        ))}
      </div>
      <h2 className="font-display text-2xl md:text-3xl font-extrabold">How to get your beat</h2>
      <ol className="fx-steps">
        {steps.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <Icon className="w-6 h-6 mb-3 text-[var(--accent)]" />
            <h3 className="font-semibold mb-1">{title}</h3>
            <p className="text-sm text-[var(--muted)]">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

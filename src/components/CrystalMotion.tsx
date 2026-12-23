import { useEffect } from 'react';

/**
 * Ambient refractive crystal backdrop layered behind frosted glass surfaces.
 * Uses compositor-only transforms and dual light/dark tones so text stays crisp.
 */
export function CrystalBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#EEF3FB] dark:bg-[#060A13] transition-colors duration-300"
    >
      {/* Top-left sapphire / glacier prism glow */}
      <div className="crystal-orb-a absolute -top-36 -left-28 h-[520px] w-[520px] rounded-full bg-indigo-400/28 dark:bg-indigo-600/22 blur-[96px]" />

      {/* Right cyan / ice refraction */}
      <div className="crystal-orb-b absolute top-[18%] -right-32 h-[480px] w-[480px] rounded-full bg-sky-300/32 dark:bg-sky-500/16 blur-[104px]" />

      {/* Bottom amethyst mist */}
      <div className="crystal-orb-c absolute -bottom-44 left-[26%] h-[540px] w-[540px] rounded-full bg-violet-300/26 dark:bg-violet-600/18 blur-[110px]" />

      {/* Whisper-light faceted diagonal sheen & fine grid */}
      <div className="crystal-prism-grid absolute inset-0 opacity-75 dark:opacity-100" />
    </div>
  );
}

/**
 * Global delegated touch & click crystal ripple effect.
 * Spawns a transient clipped overlay aligned to the target element's rounded bounds
 * so interactive buttons, nav items, quiz choices, and cards gain tactile ripples
 * without interfering with layout overflow clipping or event propagation.
 */
export function useCrystalTouchRipple() {
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const handlePointerDown = (event: PointerEvent) => {
      if (reducedMotion.matches) return;
      if (event.button !== 0 && event.pointerType === 'mouse') return;

      const rawTarget = event.target as HTMLElement | null;
      if (!rawTarget) return;

      const target = rawTarget.closest<HTMLElement>(
        'button:not(:disabled), a[href], [data-crystal-touch="true"]',
      );
      if (!target) return;

      const rect = target.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12) return;

      const computed = window.getComputedStyle(target);

      const overlay = document.createElement('span');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.style.position = 'fixed';
      overlay.style.left = `${rect.left}px`;
      overlay.style.top = `${rect.top}px`;
      overlay.style.width = `${rect.width}px`;
      overlay.style.height = `${rect.height}px`;
      overlay.style.borderRadius = computed.borderRadius || '0px';
      overlay.style.overflow = 'hidden';
      overlay.style.pointerEvents = 'none';
      overlay.style.zIndex = '9999';

      const wave = document.createElement('span');
      wave.className = 'crystal-ripple-wave';

      const localX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
      const localY = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
      const maxX = Math.max(localX, rect.width - localX);
      const maxY = Math.max(localY, rect.height - localY);
      const diameter = Math.ceil(Math.hypot(maxX, maxY) * 2.15);

      wave.style.left = `${localX}px`;
      wave.style.top = `${localY}px`;
      wave.style.width = `${diameter}px`;
      wave.style.height = `${diameter}px`;

      overlay.appendChild(wave);
      document.body.appendChild(overlay);

      window.setTimeout(() => {
        overlay.remove();
      }, 560);
    };

    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);
}

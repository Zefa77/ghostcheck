import { useEffect, useRef } from "react";
import {
  createOrbitalSphereRenderer,
  ORBITAL_SPHERE_DEFAULTS,
  type OrbitalSphereOptions,
} from "@/components/ui/orbital-sphere-utils/orbitalSphereRenderer";
import { cn } from "@/lib/utils";

export type OrbitalSphereBackgroundProps = Partial<OrbitalSphereOptions> & {
  className?: string;
  centered?: boolean;
};

export function OrbitalSphereBackground({
  className,
  centered = false,
  ...props
}: OrbitalSphereBackgroundProps) {
  const options = { ...ORBITAL_SPHERE_DEFAULTS, ...props };
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const optionsRef = useRef(options);
  const refreshRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    optionsRef.current = options;
    refreshRef.current?.();
  }, [options]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    let renderer: ReturnType<typeof createOrbitalSphereRenderer>;
    try {
      renderer = createOrbitalSphereRenderer(canvas, () => optionsRef.current, centered);
    } catch {
      // The host's background remains visible when WebGL is unavailable.
      return;
    }

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame: number | null = null;
    let lastTime: number | null = null;
    let visible = false;
    let hasSize = false;

    const drawable = () => visible && hasSize && !document.hidden;
    const moving = () => drawable() && !motion.matches && optionsRef.current.speed !== 0;

    function tick(time: number) {
      frame = null;
      if (!moving()) return;
      renderer.render(lastTime === null ? 0 : (time - lastTime) / 1000);
      lastTime = time;
      frame = requestAnimationFrame(tick);
    }

    function refresh() {
      if (drawable()) renderer.render();
      if (moving()) {
        frame ??= requestAnimationFrame(tick);
      } else {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        lastTime = null;
      }
    }

    const resize = () => {
      const bounds = host.getBoundingClientRect();
      hasSize = bounds.width > 0 && bounds.height > 0;
      if (hasSize) renderer.resize(bounds.width, bounds.height);
      refresh();
    };

    const resizeObserver = new ResizeObserver(resize);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      refresh();
    });
    resizeObserver.observe(host);
    intersection.observe(host);
    motion.addEventListener("change", refresh);
    document.addEventListener("visibilitychange", refresh);
    refreshRef.current = refresh;

    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      motion.removeEventListener("change", refresh);
      document.removeEventListener("visibilitychange", refresh);
      refreshRef.current = null;
      renderer.dispose();
    };
  }, [centered]);

  return (
    <div ref={hostRef} className={cn("threeui-background orbital-sphere", className)} aria-hidden="true">
      <canvas ref={canvasRef} style={options.hue ? { filter: `hue-rotate(${options.hue}deg)` } : undefined} />
    </div>
  );
}

export default OrbitalSphereBackground;

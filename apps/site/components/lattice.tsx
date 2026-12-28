"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { IconPause, IconPlay } from "./icons";

/**
 * A slowly turning 3-D lattice: the mathematical object ML-DSA's security rests on.
 * Canvas 2D, ~250 points, paused off-screen, static under prefers-reduced-motion.
 */
export function Lattice({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  const t = useTranslations("common");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);

    const N = 7;
    const pts: [number, number, number][] = [];
    for (let x = 0; x < N; x++)
      for (let y = 0; y < N; y++)
        for (let z = 0; z < 5; z++) {
          // A slightly skewed basis, so it reads as a lattice rather than a cube grid.
          const bx = x - (N - 1) / 2,
            by = y - (N - 1) / 2,
            bz = z - 2;
          pts.push([bx + 0.32 * by, by + 0.18 * bz, bz + 0.22 * bx]);
        }
    const path = [0, 1, 2, 3, 4].map((k) => (3 * N + 3) * 5 + k).concat([(4 * N + 3) * 5 + 4, (4 * N + 4) * 5 + 4]);

    const ink = tone === "dark" ? "245,241,232" : "11,27,63";
    let w = 0,
      h = 0,
      dpr = 1,
      raf = 0,
      visible = true,
      angle = 0.6,
      last = performance.now();

    const resize = () => {
      const r = el.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width;
      h = r.height;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (time: number) => {
      ctx.clearRect(0, 0, w, h);
      const s = Math.min(w, h) / 10.5;
      const cy = Math.cos(angle),
        sy = Math.sin(angle);
      const tilt = 0.42,
        ct = Math.cos(tilt),
        st = Math.sin(tilt);
      const proj = pts.map(([x, y, z]) => {
        const x1 = x * cy - z * sy,
          z1 = x * sy + z * cy;
        const y1 = y * ct - z1 * st,
          z2 = y * st + z1 * ct;
        const p = 14 / (14 + z2);
        return { x: w / 2 + x1 * s * p, y: h / 2 + y1 * s * p, z: z2, p };
      });
      // Edges along the first basis vector, faint.
      ctx.lineWidth = 1;
      for (let i = 0; i < pts.length; i++) {
        const j = i + 5 * N;
        if (j >= pts.length) continue;
        const a = proj[i],
          b = proj[j];
        if (!a || !b) continue;
        ctx.strokeStyle = `rgba(${ink},${0.05 + 0.05 * a.p})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      for (const q of proj) {
        const r = 1.1 + 1.6 * q.p * (1 - q.z / 14);
        ctx.fillStyle = `rgba(${ink},${0.18 + 0.5 * Math.max(0, 1 - (q.z + 4) / 9)})`;
        ctx.beginPath();
        ctx.arc(q.x, q.y, Math.max(0.6, r), 0, Math.PI * 2);
        ctx.fill();
      }
      // The copper "short vector": a path through the lattice with a travelling pulse.
      ctx.strokeStyle = "rgba(168,70,28,0.75)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      path.forEach((idx, k) => {
        const q = proj[idx];
        if (!q) return;
        if (k === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      });
      ctx.stroke();
      const tt = ((time / 2600) % 1) * (path.length - 1);
      const k = Math.floor(tt),
        f = tt - k;
      const a = proj[path[k] ?? -1],
        b = proj[path[Math.min(k + 1, path.length - 1)] ?? -1];
      if (a && b) {
        const x = a.x + (b.x - a.x) * f,
          y = a.y + (b.y - a.y) * f;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 16);
        g.addColorStop(0, "rgba(224,138,92,0.9)");
        g.addColorStop(1, "rgba(224,138,92,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const idx of path) {
        const q = proj[idx];
        if (!q) continue;
        ctx.fillStyle = "#a8461c";
        ctx.beginPath();
        ctx.arc(q.x, q.y, 2.8 * q.p, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (!pausedRef.current && visible) angle += dt * 0.00009;
      draw(now);
      raf = requestAnimationFrame(loop);
    };

    resize();
    const ro = new ResizeObserver(() => {
      resize();
      draw(performance.now());
    });
    ro.observe(el);
    const io = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      if (mq.matches) return;
      cancelAnimationFrame(raf);
      if (visible) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    });
    io.observe(el);
    if (mq.matches) draw(0);
    else raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [tone]);

  return (
    <div className={`${/\b(absolute|fixed)\b/.test(className) ? "" : "relative"} ${className}`}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      {!reduced && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? t("play") : t("pause")}
          className={`absolute bottom-2 end-2 grid h-11 w-11 place-items-center rounded-full transition-colors ${tone === "dark" ? "text-paper/75 hover:bg-white/10 hover:text-paper" : "text-navy/70 hover:bg-sand hover:text-navy"}`}
        >
          {paused ? <IconPlay className="h-4 w-4" /> : <IconPause className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}

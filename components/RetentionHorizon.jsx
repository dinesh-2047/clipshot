"use client";

import { useEffect, useRef } from "react";

/**
 * Subtle full-width cinema retention & waveform horizon rendered on HTML5 Canvas.
 * Crisp hairline curves, zero neon blobs, 60fps with clean unmount disposal.
 */
export default function RetentionHorizon() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let pointerX = 0.5;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth || 1200;
      height = canvas.clientHeight || 220;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const onMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) {
        pointerX = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const start = performance.now();

    const drawCurve = (t, ampScale, freq, phase, color, lineWidth, fillTop) => {
      ctx.beginPath();
      const steps = 140;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = u * width;

        // Retention spikes centered near 0.3, 0.58, 0.8 plus subtle pointer boost
        const p1 = Math.exp(-Math.pow((u - 0.28) * 10, 2)) * 34;
        const p2 = Math.exp(-Math.pow((u - 0.56) * 8, 2)) * 46;
        const p3 = Math.exp(-Math.pow((u - 0.82) * 11, 2)) * 28;
        const cursorPull = Math.exp(-Math.pow((u - pointerX) * 7, 2)) * 18;

        const wave =
          Math.sin(u * freq + t * 1.4 + phase) * 8 +
          Math.cos(u * (freq * 1.7) - t * 0.9) * 4;

        const y = height * 0.72 - (p1 + p2 + p3 + cursorPull + wave) * ampScale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();

      if (fillTop) {
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, height * 0.15, 0, height);
        grad.addColorStop(0, fillTop);
        grad.addColorStop(1, "rgba(7, 8, 10, 0)");
        ctx.fillStyle = grad;
        ctx.fill();
      }
    };

    const render = (now) => {
      rafId = requestAnimationFrame(render);
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, width, height);

      drawCurve(t, 0.65, 9, 0.8, "rgba(255, 255, 255, 0.08)", 1, null);
      drawCurve(t, 0.9, 12, 0, "rgba(255, 69, 34, 0.55)", 1.5, "rgba(255, 69, 34, 0.10)");
      drawCurve(t, 0.55, 15, 2.1, "rgba(200, 255, 0, 0.35)", 1.1, null);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none w-full h-full block"
    />
  );
}


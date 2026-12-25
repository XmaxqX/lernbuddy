"use client";

import { useEffect, useRef } from "react";

interface VoiceLineProps {
  levels: () => { student: number; tutor: number };
  className?: string;
}

/** Pixels per second the paper moves under the pen. */
const PAPER_SPEED = 62;
const LOOPS_PER_SECOND = 2.3;
const PEN_AT = 0.8;

interface Dot {
  x: number;
  y: number;
  color: string;
}

/**
 * Whoever speaks writes: the voice becomes a line of cursive loops, in red
 * when the tutor talks and in ink blue when the student does.
 */
export function VoiceLine({ levels, className }: VoiceLineProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const style = getComputedStyle(canvas);
    const ink = {
      tutor: style.getPropertyValue("--redpen").trim(),
      student: style.getPropertyValue("--primary").trim(),
      idle: style.getPropertyValue("--input").trim(),
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    let dots: Dot[] = [];
    let paper = 0;
    let phase = 0;
    let size = 0;
    let last = performance.now();
    let frame = 0;

    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      const elapsed = Math.min(0.05, (time - last) / 1000);
      last = time;
      const { student, tutor } = levels();
      const loudest = Math.max(student, tutor);
      const speaking = loudest > 0.02;
      const color = !speaking && size < 0.08 ? ink.idle : tutor >= student ? ink.tutor : ink.student;
      size += ((speaking ? Math.min(1, 0.3 + loudest) : 0) - size) * (1 - Math.exp(-elapsed * 8));
      const base = height * 0.74;
      context.clearRect(0, 0, width, height);
      context.lineWidth = 2.25;
      context.lineCap = "round";
      context.lineJoin = "round";

      if (still) {
        context.strokeStyle = color;
        context.lineWidth = 2.25 + size * 5;
        context.beginPath();
        context.moveTo(width * 0.2, base);
        context.lineTo(width * 0.8, base);
        context.stroke();
        return;
      }

      paper += PAPER_SPEED * elapsed;
      phase += elapsed * Math.PI * 2 * LOOPS_PER_SECOND;
      const radius = size * height * 0.3;
      const up = radius * (1 - Math.cos(phase));
      // Loops lean to the right, like handwriting.
      dots.push({ x: paper + radius * 0.62 * Math.sin(phase) + up * 0.22, y: base - up, color });
      const start = paper - width * PEN_AT;
      dots = dots.filter((dot) => dot.x > start - 40);

      const shift = -start;
      for (let i = 1; i < dots.length; ) {
        const stroke = dots[i].color;
        context.strokeStyle = stroke;
        context.beginPath();
        context.moveTo(dots[i - 1].x + shift, dots[i - 1].y);
        while (i < dots.length && dots[i].color === stroke) {
          context.lineTo(dots[i].x + shift, dots[i].y);
          i += 1;
        }
        context.stroke();
      }
      const tip = dots.at(-1);
      if (tip) {
        context.fillStyle = tip.color;
        context.beginPath();
        context.arc(tip.x + shift, tip.y, 3, 0, Math.PI * 2);
        context.fill();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [levels]);

  return <canvas ref={canvasRef} aria-hidden className={className} />;
}

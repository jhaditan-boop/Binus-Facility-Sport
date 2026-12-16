"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";

export interface NavMenuItem {
  href: string;
  label: string;
  shortLabel: string;
  Icon: React.ComponentType<{ className?: string }>;
}

interface LiquidGlassNavProps {
  items: NavMenuItem[];
  pathname: string;
  variant: "desktop" | "mobile";
  roleKey: string;
  ariaLabel: string;
}

interface PillSnapshot {
  x: number;
  width: number;
  href: string;
  at: number;
}

// Menyimpan posisi lensa aktif terakhir per varian dan peran agar transisi tetap mulus saat AppShell remount antar rute Next.js
const pillMemory = new Map<string, PillSnapshot>();

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const LIQUID_TRANSITION =
  "transform 400ms cubic-bezier(0.22, 1, 0.36, 1), width 400ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease";

export function LiquidGlassNav({
  items,
  pathname,
  variant,
  roleKey,
  ariaLabel,
}: LiquidGlassNavProps) {
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);
  const [pillReady, setPillReady] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());

  const memoryKey = `${variant}:${roleKey}`;

  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const targetPath = optimisticHref ?? pathname;
  const activeItem =
    items.find(
      (item) => targetPath === item.href || targetPath.startsWith(`${item.href}/`)
    ) ?? items[0];
  const activeHref = activeItem?.href ?? "";

  useIsomorphicLayoutEffect(() => {
    const track = trackRef.current;
    const pill = pillRef.current;
    const activeEl = itemRefs.current.get(activeHref);

    if (!track || !pill || !activeEl || activeEl.offsetWidth === 0) {
      return;
    }

    const targetX = activeEl.offsetLeft;
    const targetW = activeEl.offsetWidth;
    const prev = pillMemory.get(memoryKey);
    const validPrev =
      prev && prev.width > 0 && Date.now() - prev.at < 15000 ? prev : null;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let settleTimer: number | undefined;
    let finishTimer: number | undefined;

    if (
      validPrev &&
      !reducedMotion &&
      (Math.abs(validPrev.x - targetX) > 1 ||
        Math.abs(validPrev.width - targetW) > 1)
    ) {
      // Mulai dari koordinat tepat sebelumnya (atau mid-flight) sebelum browser melukis frame pertama
      pill.style.transition = "none";
      pill.style.opacity = "1";
      pill.style.width = `${validPrev.width}px`;
      pill.style.transform = `translate3d(${validPrev.x}px, 0, 0) scaleX(1) scaleY(1)`;
      void pill.getBoundingClientRect();

      // Luncurkan lensa dengan sedikit peregangan cair (liquid stretch) lalu kembali ke skala natural
      pill.style.transition = LIQUID_TRANSITION;
      pill.dataset.moving = "true";
      pill.style.width = `${targetW}px`;
      pill.style.transform = `translate3d(${targetX}px, 0, 0) scaleX(1.04) scaleY(0.96)`;

      settleTimer = window.setTimeout(() => {
        if (!pillRef.current) return;
        pillRef.current.style.transform = `translate3d(${targetX}px, 0, 0) scaleX(1) scaleY(1)`;
      }, 210);

      finishTimer = window.setTimeout(() => {
        if (!pillRef.current) return;
        delete pillRef.current.dataset.moving;
      }, 410);
    } else {
      pill.style.transition = "none";
      pill.style.opacity = "1";
      pill.style.width = `${targetW}px`;
      pill.style.transform = `translate3d(${targetX}px, 0, 0) scaleX(1) scaleY(1)`;
      delete pill.dataset.moving;
    }

    setPillReady(true);
    pillMemory.set(memoryKey, {
      x: targetX,
      width: targetW,
      href: activeHref,
      at: Date.now(),
    });

    return () => {
      if (settleTimer !== undefined) window.clearTimeout(settleTimer);
      if (finishTimer !== undefined) window.clearTimeout(finishTimer);

      const currentTrack = trackRef.current;
      const currentPill = pillRef.current;
      if (currentTrack && currentPill) {
        const trackRect = currentTrack.getBoundingClientRect();
        const pillRect = currentPill.getBoundingClientRect();
        if (trackRect.width > 0 && pillRect.width > 0) {
          pillMemory.set(memoryKey, {
            x: pillRect.left - trackRect.left,
            width: pillRect.width,
            href: activeHref,
            at: Date.now(),
          });
        }
      }
    };
  }, [activeHref, memoryKey, items.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;

    const alignPill = () => {
      const pill = pillRef.current;
      const activeEl = itemRefs.current.get(activeHref);
      if (!pill || !activeEl || activeEl.offsetWidth === 0) return;
      if (pill.dataset.moving === "true") return;

      const targetX = activeEl.offsetLeft;
      const targetW = activeEl.offsetWidth;
      pill.style.transition = "none";
      pill.style.opacity = "1";
      pill.style.width = `${targetW}px`;
      pill.style.transform = `translate3d(${targetX}px, 0, 0) scaleX(1) scaleY(1)`;
      setPillReady(true);
      pillMemory.set(memoryKey, {
        x: targetX,
        width: targetW,
        href: activeHref,
        at: Date.now(),
      });
    };

    const observer = new ResizeObserver(alignPill);
    observer.observe(track);
    window.addEventListener("resize", alignPill);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", alignPill);
    };
  }, [activeHref, memoryKey]);

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    if (
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      href === activeHref
    ) {
      return;
    }

    const track = trackRef.current;
    const pill = pillRef.current;
    if (track && pill && pillReady) {
      const trackRect = track.getBoundingClientRect();
      const pillRect = pill.getBoundingClientRect();
      if (trackRect.width > 0 && pillRect.width > 0) {
        pillMemory.set(memoryKey, {
          x: pillRect.left - trackRect.left,
          width: pillRect.width,
          href: activeHref,
          at: Date.now(),
        });
      }
    }

    setOptimisticHref(href);
  };

  if (variant === "desktop") {
    return (
      <nav
        className="hidden lg:flex items-center"
        aria-label={ariaLabel}
        data-taskbar-variant="desktop"
      >
        <div ref={trackRef} className="lg-taskbar-top">
          <span
            ref={pillRef}
            data-liquid-pill="desktop"
            aria-hidden="true"
            className="lg-pill-top"
            style={{ opacity: pillReady ? 1 : 0 }}
          />
          {items.map((item) => {
            const isActive = item.href === activeHref;
            const Icon = item.Icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                ref={(el) => {
                  if (el) {
                    itemRefs.current.set(item.href, el);
                  } else {
                    itemRefs.current.delete(item.href);
                  }
                }}
                onClick={(e) => handleLinkClick(e, item.href)}
                aria-current={isActive ? "page" : undefined}
                className={`relative z-10 min-h-[44px] px-3.5 py-2 rounded-xl inline-flex items-center gap-2 text-[13.5px] select-none transition-[color,transform,background-color] duration-200 active:scale-[0.97] ${
                  isActive
                    ? `text-white font-bold ${
                        !pillReady ? "bg-binus-navy" : ""
                      }`
                    : "text-slate-600 font-semibold hover:text-slate-900 hover:bg-slate-200/60"
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                    isActive ? "-translate-y-[0.5px] scale-105" : ""
                  }`}
                />
                <span className="whitespace-nowrap">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    );
  }

  return (
    <nav
      aria-label={ariaLabel}
      data-taskbar-variant="mobile"
      className="lg:hidden fixed inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[min(92vw,580px)] z-30"
      style={{
        bottom: "max(0.65rem, env(safe-area-inset-bottom))",
      }}
    >
      <div
        ref={trackRef}
        className="lg-taskbar-bottom relative grid gap-1"
        style={{
          gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
        }}
      >
        <span
          ref={pillRef}
          data-liquid-pill="mobile"
          aria-hidden="true"
          className="lg-pill-bottom"
          style={{ opacity: pillReady ? 1 : 0 }}
        />
        {items.map((item) => {
          const isActive = item.href === activeHref;
          const Icon = item.Icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              ref={(el) => {
                if (el) {
                  itemRefs.current.set(item.href, el);
                } else {
                  itemRefs.current.delete(item.href);
                }
              }}
              onClick={(e) => handleLinkClick(e, item.href)}
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
              className={`relative z-10 min-h-[52px] min-w-[44px] px-1 py-1.5 rounded-[15px] flex flex-col items-center justify-center gap-0.5 text-center select-none transition-[color,transform,background-color] duration-200 active:scale-[0.96] ${
                isActive
                  ? `text-white font-bold ${!pillReady ? "bg-binus-navy" : ""}`
                  : "text-slate-600 font-semibold hover:text-slate-900 hover:bg-slate-100/80"
              }`}
            >
              <Icon
                className={`w-[18px] h-[18px] shrink-0 transition-transform duration-200 ${
                  isActive ? "-translate-y-[1px] scale-105" : ""
                }`}
              />
              <span className="sm:hidden text-[10.5px] leading-tight tracking-tight truncate max-w-full">
                {item.shortLabel}
              </span>
              <span className="hidden sm:inline text-[11.5px] leading-tight truncate max-w-full">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

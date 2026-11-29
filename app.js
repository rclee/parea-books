(() => {
  const header = document.getElementById("site-header");
  const runway = document.getElementById("top");
  const video = document.getElementById("hero-video");
  const canvas = document.getElementById("hero-scrub-canvas");
  const startStill = document.getElementById("hero-start-still");
  const endStill = document.getElementById("hero-end-still");
  const scrimLeft = document.getElementById("hero-scrim-left");
  const exteriorCopy = document.getElementById("hero-exterior-copy");
  const interiorCopy = document.getElementById("hero-interior-copy");
  const stepInsideBtn = document.getElementById("step-inside-btn");
  const scrollCueLabel = document.getElementById("scroll-cue-label");
  const progressFill = document.getElementById("flyin-progress-fill");
  const stepLabel = document.getElementById("flyin-step-label");
  const layers = Array.from(document.querySelectorAll("[data-parallax-depth]"));
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  let reducedMotion = motionQuery.matches;
  let targetProgress = 0;
  let currentProgress = 0;
  let lastTimestamp = 0;
  let rafId = null;

  // 97 full-native-fps WebP frames pre-decoded to GPU ImageBitmaps + sub-frame crossfade blending
  const FRAME_COUNT = 97;
  const bitmaps = new Array(FRAME_COUNT).fill(null);
  let lastRenderedProgress = -1;
  let preloadStarted = false;
  const ctx = canvas ? canvas.getContext("2d", { alpha: false, desynchronized: true }) : null;

  const smoothstep = (edge0, edge1, x) => {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };

  const resizeCanvas = () => {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      lastRenderedProgress = -1;
    }
  };

  const drawCover = (img, alpha) => {
    if (!ctx || !canvas || !img) return;
    const iw = img.width || img.naturalWidth;
    const ih = img.height || img.naturalHeight;
    if (!iw || !ih) return;
    const cw = canvas.width;
    const ch = canvas.height;
    const scale = Math.max(cw / iw, ch / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) * 0.5;
    const dy = (ch - dh) * 0.5;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, dx, dy, dw, dh);
  };

  const loadSingleFrame = (idx) => {
    const url = `assets/flyin/f_${String(idx + 1).padStart(3, "0")}.webp`;
    if (typeof createImageBitmap === "function") {
      return fetch(url)
        .then((r) => (r.ok ? r.blob() : null))
        .then((blob) => (blob ? createImageBitmap(blob) : null))
        .then((bmp) => {
          if (bmp) {
            bitmaps[idx] = bmp;
            lastRenderedProgress = -1;
            scheduleLoop();
          }
        })
        .catch(() => {});
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        bitmaps[idx] = img;
        lastRenderedProgress = -1;
        scheduleLoop();
        resolve();
      };
      img.onerror = resolve;
      img.src = url;
    });
  };

  const preloadFrames = () => {
    if (reducedMotion || !canvas || preloadStarted) return;
    preloadStarted = true;

    // Multi-pass progressive load: coarse keyframes first (every 8th), then 4th, 2nd, then all remaining
    const order = [];
    const added = new Set();
    for (const step of [8, 4, 2, 1]) {
      for (let i = 0; i < FRAME_COUNT; i += step) {
        if (!added.has(i)) {
          added.add(i);
          order.push(i);
        }
      }
    }

    // Bounded parallel queue (8 concurrent) so browser stays silky-responsive while pre-decoding
    let cursor = 0;
    const CONCURRENCY = 8;
    const pump = () => {
      if (cursor >= order.length) return;
      const idx = order[cursor++];
      loadSingleFrame(idx).finally(pump);
    };
    for (let i = 0; i < CONCURRENCY; i++) pump();
  };

  const getNearestFrame = (idx) => {
    if (bitmaps[idx]) return { idx, img: bitmaps[idx] };
    for (let offset = 1; offset < FRAME_COUNT; offset++) {
      if (idx - offset >= 0 && bitmaps[idx - offset]) {
        return { idx: idx - offset, img: bitmaps[idx - offset] };
      }
      if (idx + offset < FRAME_COUNT && bitmaps[idx + offset]) {
        return { idx: idx + offset, img: bitmaps[idx + offset] };
      }
    }
    return null;
  };

  const drawBlendedFrame = (p) => {
    if (!ctx || !canvas) return;
    if (Math.abs(p - lastRenderedProgress) < 0.00025) return;

    const exact = p * (FRAME_COUNT - 1);
    const i0 = Math.min(FRAME_COUNT - 1, Math.max(0, Math.floor(exact)));
    const i1 = Math.min(FRAME_COUNT - 1, i0 + 1);
    const frac = exact - i0;

    const f0 = bitmaps[i0];
    const f1 = bitmaps[i1];

    if (f0 && f1 && i0 !== i1 && frac > 0.01 && frac < 0.99) {
      drawCover(f0, 1);
      drawCover(f1, frac);
      ctx.globalAlpha = 1;
      lastRenderedProgress = p;
      return;
    }

    const nearest = getNearestFrame(Math.round(exact));
    if (nearest) {
      drawCover(nearest.img, 1);
      ctx.globalAlpha = 1;
      lastRenderedProgress = p;
    }
  };

  const computeHeroProgress = () => {
    if (!runway || reducedMotion) return 0;
    const rect = runway.getBoundingClientRect();
    const scrollable = Math.max(1, runway.offsetHeight - window.innerHeight);
    return Math.max(0, Math.min(1, -rect.top / scrollable));
  };

  const applyFlyIn = (p) => {
    if (reducedMotion) {
      if (startStill) startStill.style.opacity = "1";
      if (endStill) endStill.style.opacity = "0";
      if (exteriorCopy) {
        exteriorCopy.style.opacity = "1";
        exteriorCopy.style.transform = "none";
      }
      if (video) video.pause();
      return;
    }

    // Paint sub-frame blended GPU bitmap on <canvas> — zero video-decoder seek stalls!
    drawBlendedFrame(p);

    // Smoothstep crossfade between native 1920x1080 real stills and the canvas fly-in
    if (startStill) {
      const startAlpha = 1 - smoothstep(0.0, 0.08, p);
      startStill.style.opacity = startAlpha.toFixed(4);
    }
    if (endStill) {
      const endAlpha = smoothstep(0.88, 0.99, p);
      endStill.style.opacity = endAlpha.toFixed(4);
    }

    if (scrimLeft) {
      const scrimOpacity = 1 - 0.82 * smoothstep(0.0, 0.55, p);
      scrimLeft.style.opacity = scrimOpacity.toFixed(4);
    }

    if (exteriorCopy) {
      const fadeOut = 1 - smoothstep(0.02, 0.34, p);
      const shiftY = -smoothstep(0, 0.38, p) * 58;
      exteriorCopy.style.opacity = fadeOut.toFixed(4);
      exteriorCopy.style.transform = `translate3d(0, ${shiftY.toFixed(2)}px, 0)`;
      exteriorCopy.style.pointerEvents = fadeOut < 0.15 ? "none" : "auto";
    }

    if (interiorCopy) {
      const fadeIn = smoothstep(0.66, 0.90, p);
      const riseY = (1 - fadeIn) * 24;
      interiorCopy.style.opacity = fadeIn.toFixed(4);
      interiorCopy.style.transform = `translate3d(0, ${riseY.toFixed(2)}px, 0)`;
      interiorCopy.setAttribute("aria-hidden", String(fadeIn < 0.1));
    }

    if (progressFill) {
      progressFill.style.transform = `scaleX(${p.toFixed(4)})`;
    }
    if (stepLabel) {
      if (p < 0.22) stepLabel.textContent = "Sint Pieterstraat";
      else if (p < 0.68) stepLabel.textContent = "Through the Doorway";
      else stepLabel.textContent = "Inside Paréa Books";
    }
    if (scrollCueLabel && stepInsideBtn) {
      scrollCueLabel.textContent = p > 0.72 ? "Continue to Our Story" : "Scroll to step inside";
    }
  };

  const updateParallax = () => {
    if (header) {
      const threshold = runway ? Math.max(40, runway.offsetHeight - window.innerHeight * 0.25) : 40;
      header.classList.toggle("is-elevated", window.scrollY > threshold);
    }

    const viewportH = window.innerHeight || 800;
    const isMobile = window.innerWidth < 768;
    const damping = isMobile ? 0.55 : 1;

    for (const el of layers) {
      if (reducedMotion) {
        el.style.transform = "none";
        continue;
      }

      const rect = el.getBoundingClientRect();
      if (rect.bottom < -viewportH * 0.6 || rect.top > viewportH * 1.6) {
        continue;
      }

      const speed = parseFloat(el.dataset.parallaxSpeed || "0.08");
      const maxShift = parseFloat(el.dataset.parallaxMax || "36");
      const scale = parseFloat(el.dataset.parallaxScale || "1");

      const elementCenter = rect.top + rect.height * 0.5;
      const offset = elementCenter - viewportH * 0.5;
      const limit = maxShift * damping;
      const shift = Math.max(-limit, Math.min(limit, offset * speed * damping));

      if (scale !== 1) {
        el.style.transform = `translate3d(0, ${shift.toFixed(2)}px, 0) scale(${scale})`;
      } else {
        el.style.transform = `translate3d(0, ${shift.toFixed(2)}px, 0)`;
      }
    }
  };

  const tick = (now) => {
    rafId = null;
    const dt = lastTimestamp ? Math.min(0.05, Math.max(0.004, (now - lastTimestamp) / 1000)) : 0.016;
    lastTimestamp = now;

    targetProgress = computeHeroProgress();

    if (reducedMotion) {
      currentProgress = 0;
    } else {
      // Frame-rate-independent cinema exponential damping (smooth on 60Hz, 120Hz, 144Hz & touch)
      const diff = targetProgress - currentProgress;
      const alpha = 1 - Math.exp(-8.5 * dt);
      currentProgress = Math.abs(diff) < 0.0003 ? targetProgress : currentProgress + diff * alpha;
    }

    applyFlyIn(currentProgress);
    updateParallax();

    if (!reducedMotion && Math.abs(targetProgress - currentProgress) >= 0.0003) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      lastTimestamp = 0;
    }
  };

  const scheduleLoop = () => {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(tick);
  };

  // Cinematic custom-eased auto-glide when clicking "Scroll to step inside"
  let autoGlideRaf = null;
  const smoothScrollTo = (targetY, durationMs) => {
    if (autoGlideRaf) window.cancelAnimationFrame(autoGlideRaf);
    const startY = window.scrollY;
    const delta = targetY - startY;
    const startTime = performance.now();

    const cancelOnUserInput = () => {
      if (autoGlideRaf) {
        window.cancelAnimationFrame(autoGlideRaf);
        autoGlideRaf = null;
      }
      window.removeEventListener("wheel", cancelOnUserInput);
      window.removeEventListener("touchstart", cancelOnUserInput);
    };
    window.addEventListener("wheel", cancelOnUserInput, { passive: true, once: true });
    window.addEventListener("touchstart", cancelOnUserInput, { passive: true, once: true });

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      // Cubic ease-in-out for Steadicam acceleration/deceleration
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      window.scrollTo(0, startY + delta * eased);
      if (t < 1) {
        autoGlideRaf = window.requestAnimationFrame(step);
      } else {
        autoGlideRaf = null;
      }
    };
    autoGlideRaf = window.requestAnimationFrame(step);
  };

  if (stepInsideBtn) {
    stepInsideBtn.addEventListener("click", () => {
      if (!runway) return;
      const endOfFlyIn = runway.offsetHeight - window.innerHeight;
      if (window.scrollY < endOfFlyIn * 0.72 && !reducedMotion) {
        smoothScrollTo(endOfFlyIn, 2400);
      } else {
        const about = document.getElementById("about");
        if (about) about.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
      }
    });
  }

  motionQuery.addEventListener("change", (event) => {
    reducedMotion = event.matches;
    if (!reducedMotion) preloadFrames();
    scheduleLoop();
  });

  window.addEventListener("scroll", scheduleLoop, { passive: true });
  window.addEventListener(
    "resize",
    () => {
      resizeCanvas();
      scheduleLoop();
    },
    { passive: true },
  );
  window.addEventListener(
    "orientationchange",
    () => {
      resizeCanvas();
      scheduleLoop();
    },
    { passive: true },
  );

  if (video) {
    video.pause();
  }
  resizeCanvas();
  preloadFrames();
  scheduleLoop();
})();

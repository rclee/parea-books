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
  let rafId = null;

  // 48-frame WebP sequence for zero-latency 60fps mobile & desktop doorway scrubbing
  const FRAME_COUNT = 48;
  const frames = new Array(FRAME_COUNT).fill(null);
  let lastDrawnIdx = -1;
  const ctx = canvas ? canvas.getContext("2d", { alpha: false }) : null;

  const resizeCanvas = () => {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      lastDrawnIdx = -1;
    }
  };

  const drawCover = (img) => {
    if (!ctx || !canvas || !img || !img.complete || img.naturalWidth === 0) return;
    const cw = canvas.width;
    const ch = canvas.height;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.max(cw / iw, ch / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) * 0.5;
    const dy = (ch - dh) * 0.5;
    ctx.drawImage(img, dx, dy, dw, dh);
  };

  const preloadFrames = () => {
    if (reducedMotion || !canvas) return;
    // Load keyframes first (every 4th frame) so early scrubbing is instant, then fill in-between
    const order = [];
    for (let i = 0; i < FRAME_COUNT; i += 4) order.push(i);
    for (let i = 0; i < FRAME_COUNT; i++) {
      if (i % 4 !== 0) order.push(i);
    }

    order.forEach((idx) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        frames[idx] = img;
        if (idx === Math.round(currentProgress * (FRAME_COUNT - 1))) {
          lastDrawnIdx = -1;
          scheduleLoop();
        }
      };
      img.src = `assets/flyin/f_${String(idx + 1).padStart(2, "0")}.webp`;
    });
  };

  const getNearestLoadedFrame = (targetIdx) => {
    if (frames[targetIdx]) return frames[targetIdx];
    for (let offset = 1; offset < FRAME_COUNT; offset++) {
      if (targetIdx - offset >= 0 && frames[targetIdx - offset]) return frames[targetIdx - offset];
      if (targetIdx + offset < FRAME_COUNT && frames[targetIdx + offset]) return frames[targetIdx + offset];
    }
    return null;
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

    // Draw scrub frame onto canvas at 60fps
    const frameIdx = Math.min(FRAME_COUNT - 1, Math.max(0, Math.round(p * (FRAME_COUNT - 1))));
    if (frameIdx !== lastDrawnIdx) {
      const img = getNearestLoadedFrame(frameIdx);
      if (img) {
        drawCover(img);
        lastDrawnIdx = frameIdx;
      }
    }

    // Keep underlying 1080p <video> synced cleanly (for media semantics & fallback)
    if (video && video.readyState >= 1 && Number.isFinite(video.duration) && video.duration > 0) {
      const targetTime = p * Math.max(0, video.duration - 0.04);
      if (Math.abs(video.currentTime - targetTime) > 0.06) {
        try {
          video.currentTime = targetTime;
        } catch {
          // Ignore seek errors while buffering
        }
      }
    }

    // Seamless crossfade to razor-sharp 1080p real start/end stills at rest
    if (startStill) {
      const startAlpha = p <= 0.015 ? 1 : Math.max(0, 1 - (p - 0.015) / 0.065);
      startStill.style.opacity = startAlpha.toFixed(3);
    }
    if (endStill) {
      const endAlpha = p >= 0.92 ? Math.min(1, (p - 0.92) / 0.07) : 0;
      endStill.style.opacity = endAlpha.toFixed(3);
    }

    // Scrim eases back during doorway glide so the real shop shines through
    if (scrimLeft) {
      const scrimOpacity = Math.max(0.18, 1 - p * 1.15);
      scrimLeft.style.opacity = scrimOpacity.toFixed(3);
    }

    // Exterior hero typography glides away cleanly as camera enters doorway
    if (exteriorCopy) {
      const fadeOut = Math.max(0, Math.min(1, 1 - p / 0.34));
      const shiftY = -p * 64;
      exteriorCopy.style.opacity = fadeOut.toFixed(3);
      exteriorCopy.style.transform = `translate3d(0, ${shiftY.toFixed(1)}px, 0)`;
      exteriorCopy.style.pointerEvents = fadeOut < 0.15 ? "none" : "auto";
    }

    // Interior welcome caption arrives cleanly once inside the shop
    if (interiorCopy) {
      const fadeIn = Math.max(0, Math.min(1, (p - 0.68) / 0.22));
      const riseY = (1 - fadeIn) * 26;
      interiorCopy.style.opacity = fadeIn.toFixed(3);
      interiorCopy.style.transform = `translate3d(0, ${riseY.toFixed(1)}px, 0)`;
      interiorCopy.setAttribute("aria-hidden", String(fadeIn < 0.1));
    }

    // Update doorway progress bar & label
    if (progressFill) {
      progressFill.style.transform = `scaleX(${p.toFixed(4)})`;
    }
    if (stepLabel) {
      if (p < 0.24) stepLabel.textContent = "Sint Pieterstraat";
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

  const tick = () => {
    rafId = null;
    targetProgress = computeHeroProgress();

    if (reducedMotion) {
      currentProgress = 0;
    } else {
      const diff = targetProgress - currentProgress;
      currentProgress = Math.abs(diff) < 0.0008 ? targetProgress : currentProgress + diff * 0.16;
    }

    applyFlyIn(currentProgress);
    updateParallax();

    if (!reducedMotion && Math.abs(targetProgress - currentProgress) >= 0.0008) {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  const scheduleLoop = () => {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(tick);
  };

  if (stepInsideBtn) {
    stepInsideBtn.addEventListener("click", () => {
      if (!runway) return;
      const endOfFlyIn = runway.offsetHeight - window.innerHeight;
      if (window.scrollY < endOfFlyIn * 0.72 && !reducedMotion) {
        window.scrollTo({ top: endOfFlyIn, behavior: "smooth" });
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

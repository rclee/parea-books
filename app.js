(() => {
  const header = document.getElementById("site-header");
  const video = document.getElementById("hero-video");
  const toggleBtn = document.getElementById("video-toggle");
  const layers = Array.from(document.querySelectorAll("[data-parallax-depth]"));
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  let reducedMotion = motionQuery.matches;
  let rafId = null;

  const updateToggleUI = (isPaused) => {
    if (!toggleBtn) return;
    toggleBtn.setAttribute("aria-pressed", String(isPaused));
    toggleBtn.setAttribute(
      "aria-label",
      isPaused ? "Play background video" : "Pause background video",
    );
    toggleBtn.textContent = isPaused ? "Play Film" : "Pause Film";
  };

  const syncVideoMotion = () => {
    if (!video) return;
    if (reducedMotion) {
      video.pause();
      updateToggleUI(true);
    } else {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => updateToggleUI(false))
          .catch(() => updateToggleUI(true));
      } else {
        updateToggleUI(video.paused);
      }
    }
  };

  if (toggleBtn && video) {
    toggleBtn.addEventListener("click", () => {
      if (video.paused) {
        const p = video.play();
        if (p && typeof p.then === "function") {
          p.then(() => updateToggleUI(false)).catch(() => updateToggleUI(true));
        } else {
          updateToggleUI(false);
        }
      } else {
        video.pause();
        updateToggleUI(true);
      }
    });
  }

  const updateParallax = () => {
    rafId = null;

    if (header) {
      header.classList.toggle("is-elevated", window.scrollY > 40);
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

  const scheduleUpdate = () => {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(updateParallax);
  };

  motionQuery.addEventListener("change", (event) => {
    reducedMotion = event.matches;
    syncVideoMotion();
    scheduleUpdate();
  });

  window.addEventListener("scroll", scheduleUpdate, { passive: true });
  window.addEventListener("resize", scheduleUpdate, { passive: true });
  window.addEventListener("orientationchange", scheduleUpdate, { passive: true });

  syncVideoMotion();
  scheduleUpdate();
})();

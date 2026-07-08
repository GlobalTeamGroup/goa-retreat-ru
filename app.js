/* ============================================================
   GOA RETREAT — CINEMATIC SCROLL ENGINE
   Works for both RU (goa-retreat/) and EN (goa-retreat-en/) sites.
   EN site uses symlinked / relative frames from goa-retreat/.
   ============================================================ */

(function () {
  'use strict';

  // ---- CONFIG -------------------------------------------------------
  // Will be updated once we know actual frame count from load feedback
  const TOTAL_FRAMES   = 343;    // desktop frame count (~8fps × 43s)
  const MOBILE_FRAMES  = 341;    // mobile frame count
  const LERP           = 0.025;  // cinematic smoothness
  const CONCURRENCY    = 32;     // parallel image loads
  const PRELOAD_FIRST  = 6;      // frames to load before hiding loader

  // ---- DEVICE -------------------------------------------------------
  const isMob = window.innerWidth < 769 || /Mobi|Android|iPhone/i.test(navigator.userAgent);
  const totalFrames = isMob ? MOBILE_FRAMES : TOTAL_FRAMES;

  // Detect if we are in the EN site folder — need to go up one level for frames
  const isEN = window.location.pathname.includes('goa-retreat-en');
  const BASE  = isEN ? '../goa-retreat/' : './';
  const DIR   = isMob ? 'frames-mobile' : 'frames-webp';

  function frameSrc(i) {
    return `${BASE}${DIR}/frame_${String(i + 1).padStart(6, '0')}.webp`;
  }

  // ---- CANVAS -------------------------------------------------------
  const canvas = document.getElementById('bg-canvas');
  const ctx    = canvas.getContext('2d');
  let W, H, dpr;

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W   = window.innerWidth;
    H   = window.innerHeight;
    canvas.width  = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width  = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---- FRAME STORE --------------------------------------------------
  const frames = new Array(totalFrames).fill(null);
  let loadedCount = 0;
  let firstBatchDone = false;
  let animStarted = false;

  // ---- LOADER UI ----------------------------------------------------
  const loader    = document.getElementById('loader');
  const loaderBar = document.getElementById('loader-bar');
  const loaderTxt = document.getElementById('loader-txt');

  function setProgress(pct) {
    if (loaderBar) loaderBar.style.width = Math.round(pct) + '%';
  }

  function hideLoader() {
    if (!loader) return;
    loader.classList.add('done');
    setTimeout(() => loader.remove(), 1100);
  }

  // ---- LOAD ALL FRAMES ----------------------------------------------
  function loadFrame(i) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        frames[i] = img;
        loadedCount++;
        setProgress(loadedCount / totalFrames * 100);
        if (!firstBatchDone && loadedCount >= PRELOAD_FIRST) {
          firstBatchDone = true;
          hideLoader();
          if (!animStarted) startAnimation();
        }
        resolve();
      };
      img.onerror = () => {
        loadedCount++;
        setProgress(loadedCount / totalFrames * 100);
        resolve(); // skip bad frame gracefully
      };
      img.src = frameSrc(i);
    });
  }

  async function loadAll() {
    const queue = Array.from({ length: totalFrames }, (_, i) => i);
    async function worker() {
      while (queue.length) {
        await loadFrame(queue.shift());
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    // If preload never fired (all 404), still hide loader after 3s
    setTimeout(() => {
      if (!firstBatchDone) { firstBatchDone = true; hideLoader(); startAnimation(); }
    }, 3000);
  }

  // ---- DRAW ---------------------------------------------------------
  function drawFrame(idx) {
    ctx.clearRect(0, 0, W, H);

    const img = frames[Math.max(0, Math.min(Math.round(idx), totalFrames - 1))];
    if (img && img.complete && img.naturalWidth > 0) {
      const r  = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const iw = img.naturalWidth * r;
      const ih = img.naturalHeight * r;
      ctx.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih);
    } else {
      ctx.fillStyle = '#030c06';
      ctx.fillRect(0, 0, W, H);
    }

    // Vignette
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.15, W / 2, H / 2, H * 0.9);
    vig.addColorStop(0, 'rgba(3,12,6,0)');
    vig.addColorStop(1, 'rgba(3,12,6,0.88)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Bottom fade
    const bot = ctx.createLinearGradient(0, H * 0.55, 0, H);
    bot.addColorStop(0, 'rgba(3,12,6,0)');
    bot.addColorStop(1, 'rgba(3,12,6,0.97)');
    ctx.fillStyle = bot;
    ctx.fillRect(0, H * 0.55, W, H * 0.45);

    // Top fade (for navbar legibility)
    const top = ctx.createLinearGradient(0, 0, 0, 80);
    top.addColorStop(0, 'rgba(3,12,6,0.5)');
    top.addColorStop(1, 'rgba(3,12,6,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, 80);
  }

  // ---- ANIMATION LOOP -----------------------------------------------
  let curFrame = 0;
  let tgtFrame = 0;

  function onScroll() {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll <= 0) return;
    tgtFrame = (window.scrollY / maxScroll) * (totalFrames - 1);
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  function startAnimation() {
    animStarted = true;
    function loop() {
      requestAnimationFrame(loop);
      curFrame += (tgtFrame - curFrame) * LERP;
      drawFrame(curFrame);
    }
    loop();
  }

  // ---- SECTION ACTIVATION (IntersectionObserver) --------------------
  const scenes   = Array.from(document.querySelectorAll('.scene'));
  const navLinks = Array.from(document.querySelectorAll('.nav-links a, .mobile-menu a'));

  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const idx = scenes.indexOf(e.target);
      scenes.forEach((s, i) => s.classList.toggle('active', i === idx));
      navLinks.forEach(l => {
        const t = parseInt(l.getAttribute('data-goto'));
        l.classList.toggle('active-link', t === idx);
      });
    });
  }, { rootMargin: '-35% 0px -35% 0px', threshold: 0 });

  scenes.forEach(s => io.observe(s));

  // ---- SMOOTH SECTION SCROLL ON NAV CLICK ---------------------------
  function goToIndex(i) {
    const target = scenes[i];
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  document.querySelectorAll('[data-goto]').forEach(el => {
    el.addEventListener('click', e => {
      const i = parseInt(el.getAttribute('data-goto'));
      if (!isNaN(i)) {
        e.preventDefault();
        goToIndex(i);
        // close mobile menu if open
        const mm = document.getElementById('mobile-menu');
        const bg = document.getElementById('burger');
        if (mm) { mm.classList.remove('open'); bg && bg.classList.remove('open'); }
      }
    });
  });

  // ---- BURGER TOGGLE ------------------------------------------------
  const burger = document.getElementById('burger');
  const mMenu  = document.getElementById('mobile-menu');
  if (burger && mMenu) {
    burger.addEventListener('click', () => {
      burger.classList.toggle('open');
      mMenu.classList.toggle('open');
    });
  }

  // ---- KICK OFF ---------------------------------------------------------
  loadAll();

})();

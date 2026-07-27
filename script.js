/* =====================================================
   TROPICAL SALON — script.js
   Lenis + GSAP ScrollTrigger scroll-driven hero
   with video scrubbing across 3 clips × 4 stages
   ===================================================== */

'use strict';

/* ─────────────────────────────────────────────────────
   0. UTILITY HELPERS
   ───────────────────────────────────────────────────── */

/** Remap value from [inMin, inMax] to [outMin, outMax] */
function remap(value, inMin, inMax, outMin, outMax) {
  if (inMax === inMin) return outMin;
  return outMin + ((value - inMin) / (inMax - inMin)) * (outMax - outMin);
}

/** Clamp a value between lo and hi */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Clamped remap (auto-detects direction) */
function cr(v, i0, i1, o0, o1) {
  const t = clamp((v - i0) / (i1 - i0), 0, 1);
  return o0 + t * (o1 - o0);
}


/* ─────────────────────────────────────────────────────
   1. MOBILE DETECTION
   ───────────────────────────────────────────────────── */
const isMobile = () => window.innerWidth < 768;


/* ─────────────────────────────────────────────────────
   2. LENIS SMOOTH SCROLL  (desktop only — iOS native
      momentum scroll pairs better with ScrollTrigger)
   ───────────────────────────────────────────────────── */
let lenis;

function initLenis() {
  lenis = new Lenis({
    duration: 1.35,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    orientation: 'vertical',
    smoothWheel: true,
    wheelMultiplier: 1,
    touchMultiplier: 1.5,
  });

  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => { lenis.raf(time * 1000); });
  gsap.ticker.lagSmoothing(0);
}


/* ─────────────────────────────────────────────────────
   3. ELEMENT REFERENCES
   ───────────────────────────────────────────────────── */
const hero         = document.getElementById('hero');
const clip1        = document.getElementById('clip1');
const clip2        = document.getElementById('clip2');
const clip3        = document.getElementById('clip3');
const fb1          = document.getElementById('fb1');
const fb2          = document.getElementById('fb2');
const fb3          = document.getElementById('fb3');
const stage1       = document.getElementById('stage1');
const stage2       = document.getElementById('stage2');
const stage3       = document.getElementById('stage3');
const stage4       = document.getElementById('stage4');
const heroLogo     = document.getElementById('heroLogo');
const progressFill = document.getElementById('progressFill');
const scrollProg   = document.getElementById('scrollProgress');

const stages = [stage1, stage2, stage3, stage4];
const clips  = [clip1, clip2, clip3];
const fbs    = [fb1, fb2, fb3];


/* ─────────────────────────────────────────────────────
   4. VIDEO READY STATE TRACKING
   ───────────────────────────────────────────────────── */
const videoReady = { clip1: false, clip2: false, clip3: false };

function trackVideo(video, key) {
  if (!video) return;
  if (video.readyState >= 1) { videoReady[key] = true; return; }
  video.addEventListener('loadedmetadata', () => { videoReady[key] = true; });
  video.addEventListener('canplay',        () => { videoReady[key] = true; });
}
trackVideo(clip1, 'clip1');
trackVideo(clip2, 'clip2');
trackVideo(clip3, 'clip3');


/* ─────────────────────────────────────────────────────
   5. ARIA-HIDDEN HELPER
      Only the most-visible stage has aria-hidden=false
   ───────────────────────────────────────────────────── */
let lastAriaStage = 0;

function updateAria(ops) {
  const maxIdx = ops.indexOf(Math.max(...ops));
  if (maxIdx !== lastAriaStage) {
    stages.forEach((el, i) => {
      el.setAttribute('aria-hidden', i === maxIdx ? 'false' : 'true');
    });
    lastAriaStage = maxIdx;
  }
}


/* ─────────────────────────────────────────────────────
   5a. HERO — Unified scroll-driven scrub
       Identical behaviour on desktop AND mobile:
       • CSS sticky keeps .hero-sticky in view
       • GSAP ScrollTrigger tracks the 400vh hero runway
       • currentTime writes are RAF-throttled (40ms min
         delta) to stay smooth on iOS Safari
   ───────────────────────────────────────────────────── */

/*
 * Stage progress breakpoints (scroll 0 → 1):
 *   Stage 1 (ENTER):           fadeIn 0.00–0.07, hold 0.07–0.17, fadeOut 0.17–0.24
 *   Stage 2 (EXPERIENCE):      fadeIn 0.24–0.32, hold 0.32–0.44, fadeOut 0.44–0.51
 *   Stage 3 (DISCOVER CRAFT):  fadeIn 0.51–0.58, hold 0.58–0.70, fadeOut 0.70–0.77
 *   Stage 4 (BOOK):            fadeIn 0.77–0.86, hold 0.86–1.00
 *
 * Video cross-fades:
 *   clip1 → clip2:  [0.20, 0.30]
 *   clip2 → clip3:  [0.56, 0.65]
 *
 * Video scrub ranges:
 *   clip1:  [0.00, 0.27]
 *   clip2:  [0.22, 0.60]
 *   clip3:  [0.55, 0.82] then holds for Stage 4
 */

const STAGES = [
  { el: stage1, fi: 0.00, fip: 0.07, fo: 0.17, fop: 0.24 },
  { el: stage2, fi: 0.24, fip: 0.32, fo: 0.44, fop: 0.51 },
  { el: stage3, fi: 0.51, fip: 0.58, fo: 0.70, fop: 0.77 },
  { el: stage4, fi: 0.77, fip: 0.86, fo: 0.96, fop: 1.00 },
];

function stageOp(p, s) {
  if (p < s.fi)  return 0;
  if (p < s.fip) return cr(p, s.fi,  s.fip, 0, 1);
  if (p < s.fo)  return 1;
  if (p < s.fop) return cr(p, s.fo,  s.fop, 1, 0);
  return 0;
}

/* ── RAF-throttled video time setter ──
   iOS Safari can stall if currentTime is set every
   scroll tick. We only write if the target moved by
   > 40ms AND we're not already waiting for a frame. */
const _lastVT = { clip1: -1, clip2: -1, clip3: -1 };
const _MIN_DELTA = 0.04; // seconds
let _rafPending = false;
let _pendingVT  = null;

function scheduleVideoScrub(clip1T, clip2T, clip3T) {
  _pendingVT = { clip1T, clip2T, clip3T };
  if (_rafPending) return;
  _rafPending = true;
  requestAnimationFrame(() => {
    _rafPending = false;
    if (!_pendingVT) return;
    const { clip1T, clip2T, clip3T } = _pendingVT;
    _pendingVT = null;

    if (videoReady.clip1 && clip1.duration > 0 && Math.abs(clip1T - _lastVT.clip1) > _MIN_DELTA) {
      clip1.currentTime = clip1T; _lastVT.clip1 = clip1T;
    }
    if (videoReady.clip2 && clip2.duration > 0 && Math.abs(clip2T - _lastVT.clip2) > _MIN_DELTA) {
      clip2.currentTime = clip2T; _lastVT.clip2 = clip2T;
    }
    if (videoReady.clip3 && clip3.duration > 0 && Math.abs(clip3T - _lastVT.clip3) > _MIN_DELTA) {
      clip3.currentTime = clip3T; _lastVT.clip3 = clip3T;
    }
  });
}

function initHero() {

  // Ensure all videos are muted + playsinline (iOS Safari requirement)
  clips.forEach(v => {
    v.muted = true;
    v.setAttribute('playsinline', '');
    v.load();
    // Prevent any accidental autoplay — we scrub manually
    v.addEventListener('play', () => v.pause(), { once: true });
  });

  // Whether progress bar is horizontal (mobile) or vertical (desktop)
  const isHoriz = () => window.innerWidth < 768;

  function setProgress(p) {
    if (isHoriz()) {
      progressFill.style.width  = `${p * 100}%`;
      progressFill.style.height = '100%';
    } else {
      progressFill.style.height = `${p * 100}%`;
      progressFill.style.width  = '100%';
    }
  }

  ScrollTrigger.create({
    trigger: hero,
    start:   'top top',
    end:     'bottom bottom',
    scrub:   1,

    onUpdate(self) {
      const p = self.progress; // 0 → 1

      /* 1. Progress bar */
      setProgress(p);

      /* 2. Logo */
      heroLogo.style.opacity = String(cr(p, 0, 0.06, 0, 1));

      /* 3. Stage opacities */
      const ops = STAGES.map(s => stageOp(p, s));
      STAGES.forEach((s, i) => { s.el.style.opacity = String(ops[i]); });
      updateAria(ops);

      // Stage 4 pointer-events
      stage4.style.pointerEvents = ops[3] > 0.1 ? 'auto' : 'none';

      /* 4. Video / fallback cross-fades (direct — no RAF needed, just opacity) */
      const v1 = cr(p, 0.20, 0.30, 1, 0);
      const v2 = Math.min(cr(p, 0.20, 0.30, 0, 1), cr(p, 0.56, 0.65, 1, 0));
      const v3 = cr(p, 0.56, 0.65, 0, 1);

      clip1.style.opacity = String(v1);
      clip2.style.opacity = String(v2);
      clip3.style.opacity = String(v3);
      fb1.style.opacity   = String(v1);
      fb2.style.opacity   = String(v2);
      fb3.style.opacity   = String(v3);

      /* 5. Video scrubbing — RAF-throttled for iOS Safari */
      scheduleVideoScrub(
        cr(p, 0.00, 0.27, 0, clip1.duration || 0),
        cr(p, 0.22, 0.60, 0, clip2.duration || 0),
        cr(p, 0.55, 0.82, 0, clip3.duration || 0)
      );
    },

    onLeaveBack() {
      stage1.style.opacity = '1';
      stage1.setAttribute('aria-hidden', 'false');
      stages.slice(1).forEach(s => {
        s.style.opacity = '0';
        s.setAttribute('aria-hidden', 'true');
      });
      clip1.style.opacity = '1'; fb1.style.opacity = '1';
      clip2.style.opacity = '0'; fb2.style.opacity = '0';
      clip3.style.opacity = '0'; fb3.style.opacity = '0';
      setProgress(0);
      heroLogo.style.opacity = '0';
      lastAriaStage = 0;
    },
  });

  // Hide progress indicator once hero scrolls out of view
  ScrollTrigger.create({
    trigger:    hero,
    start:      'bottom 88%',
    onEnter:     () => { scrollProg.style.opacity = '0'; },
    onLeaveBack: () => { scrollProg.style.opacity = '1'; },
  });
}





/* ─────────────────────────────────────────────────────
   6. SCROLL REVEALS — sections below hero
   ───────────────────────────────────────────────────── */

function initRevealAnimations() {
  document.querySelectorAll('.reveal-up').forEach((el) => {
    ScrollTrigger.create({
      trigger: el,
      start:   'top 88%',
      onEnter() { el.classList.add('in-view'); },
    });
  });
}


/* ─────────────────────────────────────────────────────
   7. GALLERY PARALLAX  (desktop only)
   ───────────────────────────────────────────────────── */

function initGalleryParallax() {
  if (isMobile()) return;

  document.querySelectorAll('.gallery-item').forEach((item, i) => {
    const img = item.querySelector('img');
    if (!img) return;

    gsap.to(img, {
      y: i === 0 ? -28 : -18,
      ease: 'none',
      scrollTrigger: {
        trigger: item,
        start:   'top bottom',
        end:     'bottom top',
        scrub:   true,
      },
    });
  });
}


/* ─────────────────────────────────────────────────────
   8. LOGO CLICK — smooth scroll to top
   ───────────────────────────────────────────────────── */

function initLogoClick() {
  const logo = document.getElementById('heroLogo');
  if (!logo) return;
  logo.style.cursor = 'pointer';
  logo.addEventListener('click', () => {
    if (lenis) lenis.scrollTo(0, { duration: 1.8 });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}


/* ─────────────────────────────────────────────────────
   9. CTA SMOOTH SCROLL
   ───────────────────────────────────────────────────── */

function initCtaScroll() {
  document.querySelectorAll('a[href="#book"]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.getElementById('book');
      if (!target) return;
      if (lenis) lenis.scrollTo(target, { duration: 1.6, offset: 0 });
      else target.scrollIntoView({ behavior: 'smooth' });
    });
  });
}


/* ─────────────────────────────────────────────────────
   10. INIT
   ───────────────────────────────────────────────────── */

function init() {
  gsap.registerPlugin(ScrollTrigger);

  // Lenis smooth scroll on desktop only; iOS native momentum
  // scroll integrates more reliably with ScrollTrigger directly
  if (!isMobile()) initLenis();

  // Unified hero — same GSAP scrub on ALL breakpoints
  initHero();

  initRevealAnimations();
  initGalleryParallax();
  initLogoClick();
  initCtaScroll();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// Debounced resize — refresh ScrollTrigger measurements
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { ScrollTrigger.refresh(); }, 250);
});


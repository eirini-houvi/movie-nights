/* ============================================================
   motion.js — additive visual/interaction layer for Movie Nights.
   Does not modify app.js's state, rendering or network logic at all.
   It watches #app and #modal with a MutationObserver and layers
   loader / cursor / scroll-reveal / magnetic / tilt effects on top
   of whatever markup app.js produces. Deleting this file (and its
   <script> tag, and motion.css's <link>) fully reverts the site.
   ============================================================ */
(function(){
  "use strict";

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia && window.matchMedia("(pointer: fine)").matches;

  // ============================================================
  // Loader — brief branded intro, capped short since real data
  // (localStorage, then the shared log) can arrive well under a second.
  // ============================================================
  function runLoader(){
    var loader = document.querySelector(".loader");
    if (!loader) return;
    if (reduced){ loader.remove(); return; }

    var mark = loader.querySelector(".loader-mark");
    var bar = loader.querySelector(".loader-bar > i");
    if (mark){
      var text = mark.textContent;
      mark.textContent = "";
      text.split("").forEach(function(ch, i){
        var span = document.createElement("span");
        span.textContent = ch === " " ? " " : ch;
        span.style.transitionDelay = (i * 22) + "ms";
        mark.appendChild(span);
      });
      requestAnimationFrame(function(){
        requestAnimationFrame(function(){
          mark.querySelectorAll("span").forEach(function(s){
            s.style.transition = "transform .5s cubic-bezier(.16,1,.3,1), opacity .5s ease";
            s.style.transform = "translateY(0)";
            s.style.opacity = "1";
          });
        });
      });
    }
    if (bar){
      requestAnimationFrame(function(){
        bar.style.transition = "width .85s cubic-bezier(.16,1,.3,1)";
        bar.style.width = "100%";
      });
    }
    setTimeout(function(){
      loader.classList.add("is-hidden");
      setTimeout(function(){ loader.remove(); }, 650);
    }, 950);
  }

  // ============================================================
  // Scroll progress bar (independent of the existing nav.scrolled logic)
  // ============================================================
  function initScrollProgress(){
    var bar = document.querySelector(".scroll-progress");
    if (!bar) return;
    function update(){
      var h = document.documentElement;
      var scrollable = h.scrollHeight - h.clientHeight;
      var pct = scrollable > 0 ? (h.scrollTop / scrollable) * 100 : 0;
      bar.style.width = pct + "%";
    }
    document.addEventListener("scroll", update, { passive: true });
    update();
  }

  // ============================================================
  // Custom cursor (desktop / fine-pointer only)
  // ============================================================
  function initCustomCursor(){
    if (reduced || !fine) return;
    var dot = document.querySelector(".cursor-dot");
    var ring = document.querySelector(".cursor-ring");
    if (!dot || !ring) return;
    document.body.classList.add("has-custom-cursor");

    var mx = 0, my = 0, rx = 0, ry = 0;
    window.addEventListener("mousemove", function(e){
      mx = e.clientX; my = e.clientY;
      dot.style.transform = "translate3d(" + mx + "px," + my + "px,0) translate(-50%,-50%)";
    }, { passive: true });

    function loop(){
      rx += (mx - rx) * 0.18;
      ry += (my - ry) * 0.18;
      ring.style.transform = "translate3d(" + rx + "px," + ry + "px,0) translate(-50%,-50%)";
      requestAnimationFrame(loop);
    }
    loop();

    var HOVER_SELECTOR = "a, button, input, textarea, select, .thumb, .poster, .nextup-field";
    document.addEventListener("mouseover", function(e){
      if (e.target.closest && e.target.closest(HOVER_SELECTOR)) ring.classList.add("is-hovering");
    });
    document.addEventListener("mouseout", function(e){
      if (e.target.closest && e.target.closest(HOVER_SELECTOR)) ring.classList.remove("is-hovering");
    });
  }

  // ============================================================
  // Magnetic buttons — pulls toward the cursor within its own box.
  // Bound once per element via a data-attribute guard, so re-running
  // this after every DOM change is cheap and never double-binds.
  // ============================================================
  var MAGNETIC_SELECTOR = ".btn, .btn-play, .btn-add-toggle, .segtabs button, .seg button, .row-stats";
  function bindMagnetic(root){
    if (reduced || !fine) return;
    root.querySelectorAll(MAGNETIC_SELECTOR).forEach(function(el){
      if (el.dataset.magneticBound) return;
      el.dataset.magneticBound = "1";
      el.addEventListener("mousemove", function(e){
        var r = el.getBoundingClientRect();
        var dx = (e.clientX - (r.left + r.width / 2)) * 0.22;
        var dy = (e.clientY - (r.top + r.height / 2)) * 0.28;
        el.style.transform = "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px)";
      });
      el.addEventListener("mouseleave", function(){
        el.style.transform = "translate(0,0)";
      });
    });
  }

  // ============================================================
  // Card tilt + cursor-tracked glow (.thumb, .poster)
  // ============================================================
  var TILT_SELECTOR = ".thumb, .poster";
  function bindTilt(root){
    root.querySelectorAll(TILT_SELECTOR).forEach(function(el){
      if (el.dataset.tiltBound) return;
      el.dataset.tiltBound = "1";
      var glowClass = el.classList.contains("thumb") ? "thumb-glow" : "poster-glow";
      if (!el.querySelector("." + glowClass)){
        var glow = document.createElement("div");
        glow.className = glowClass;
        el.appendChild(glow);
      }
      if (reduced || !fine) return;
      el.addEventListener("mousemove", function(e){
        var r = el.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        el.style.setProperty("--mx", (px * 100).toFixed(1) + "%");
        el.style.setProperty("--my", (py * 100).toFixed(1) + "%");
        var rotY = (px - 0.5) * 8;
        var rotX = (0.5 - py) * 8;
        el.style.transform = "perspective(700px) rotateX(" + rotX.toFixed(2) + "deg) rotateY(" + rotY.toFixed(2) + "deg) scale(1.025)";
      });
      el.addEventListener("mouseleave", function(){
        el.style.transform = "";
      });
    });
  }

  // ============================================================
  // Scroll reveal — big structural blocks animate in once; fresh
  // card grids (thumbs/posters) animate in every time they appear.
  // ============================================================
  var revealObserver = null;
  function getRevealObserver(){
    if (revealObserver || reduced) return revealObserver;
    revealObserver = new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if (entry.isIntersecting){
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    return revealObserver;
  }

  var structuralSeen = false;
  function bindStructuralReveal(app){
    if (reduced || structuralSeen) return;
    var obs = getRevealObserver();
    if (!obs) return;
    structuralSeen = true;
    var i = 0;
    app.querySelectorAll(".stats-row, .nextup-card, .now-card, .add-card, .btn-add-toggle, .row-heading, .empty").forEach(function(el){
      el.classList.add("reveal");
      el.style.transitionDelay = Math.min(i * 70, 420) + "ms";
      obs.observe(el);
      i++;
    });
  }

  function reRevealFresh(container, selector, stagger){
    if (reduced) return;
    var obs = getRevealObserver();
    if (!obs) return;
    container.querySelectorAll(selector).forEach(function(el, i){
      if (el.dataset.revealedOnce) { el.classList.add("reveal", "is-visible"); return; }
      el.dataset.revealedOnce = "1";
      el.classList.add("reveal");
      el.style.transitionDelay = Math.min(i * stagger, 360) + "ms";
      obs.observe(el);
    });
  }

  // ============================================================
  // Stat counters — animate once on first reveal, snap live after
  // ============================================================
  var statsAnimatedOnce = false;
  function animateStatsIfNeeded(){
    if (statsAnimatedOnce) return;
    var row = document.querySelector(".stats-row");
    if (!row) return;
    var nums = row.querySelectorAll("b.tnum");
    if (!nums.length) return;

    function animateOne(el){
      var raw = el.textContent.trim();
      var target = parseFloat(raw);
      if (isNaN(target)) return;
      if (reduced){ return; }
      var t0 = null, duration = 700;
      function step(ts){
        if (!t0) t0 = ts;
        var p = Math.min(1, (ts - t0) / duration);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased);
        if (p < 1) requestAnimationFrame(step);
        else el.textContent = target;
      }
      requestAnimationFrame(step);
    }

    var io = new IntersectionObserver(function(entries, obs){
      entries.forEach(function(entry){
        if (entry.isIntersecting && !statsAnimatedOnce){
          statsAnimatedOnce = true;
          nums.forEach(animateOne);
          obs.disconnect();
        }
      });
    }, { threshold: 0.4 });
    io.observe(row);
  }

  // ============================================================
  // Re-run the layer whenever app.js repaints #app or opens #modal.
  // A MutationObserver (rather than touching app.js's render()) keeps
  // this file fully decoupled from the data/render logic.
  // ============================================================
  function enhance(){
    var app = document.getElementById("app");
    if (app){
      bindTilt(app);
      bindStructuralReveal(app);
      reRevealFresh(app, ".thumb", 45);
      animateStatsIfNeeded();
      if (!reduced){
        app.classList.remove("app-pop");
        void app.offsetWidth;
        app.classList.add("app-pop");
      }
    }
    var modal = document.getElementById("modal");
    if (modal) bindMagnetic(modal);
    reRevealFresh(document, ".poster", 35);
    bindMagnetic(document);
  }

  function debounce(fn){
    var queued = false;
    return function(){
      if (queued) return;
      queued = true;
      requestAnimationFrame(function(){ queued = false; fn(); });
    };
  }
  var scheduleEnhance = debounce(enhance);

  function watch(id){
    var el = document.getElementById(id);
    if (!el) return;
    new MutationObserver(scheduleEnhance).observe(el, { childList: true, subtree: true });
  }

  document.addEventListener("DOMContentLoaded", function(){
    runLoader();
    initScrollProgress();
    initCustomCursor();
    bindMagnetic(document);
    watch("app");
    watch("modal");
    enhance();
  });
})();

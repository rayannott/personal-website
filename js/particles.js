/**
 * Canvas-based particle system with proximity lines and mouse interaction.
 *
 * Renders floating dots that connect when near each other and gently
 * repel from the mouse cursor.
 *
 * Dots and connection lines are accumulated into a small number of Path2D
 * buckets keyed by opacity, so a frame issues a couple of dozen draw calls
 * instead of one per particle plus one per connection.
 */

(() => {
  "use strict";

  const canvas = document.getElementById("particles-canvas");
  const ctx = canvas.getContext("2d");

  if (!ctx) return;

  const PARTICLE_COUNT = 100;
  const MAX_PARTICLES = 220;
  const CONNECTION_DISTANCE = 120;
  const CONNECTION_DISTANCE_SQ = CONNECTION_DISTANCE * CONNECTION_DISTANCE;
  const MOUSE_RADIUS = 150;
  const MOUSE_REPEL_FORCE = 0.02;
  const PARTICLE_COLOR = "rgba(180, 180, 220, ";
  const LINE_COLOR = "rgba(140, 140, 200, ";
  const CONSTELLATION_SIZE = 14;
  const CONSTELLATION_RADIUS = 50;
  const MIN_RADIUS = 0.5;
  const MAX_RADIUS = 2;
  const BUCKETS = 8;
  const MAX_DPR = 2;
  const TAU = Math.PI * 2;

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frameId, lastTime;

  // One pre-built colour string per opacity bucket, so the render loop
  // never concatenates a style.
  const lineStyles = [];
  const dotStyles = [];
  for (let b = 0; b < BUCKETS; b++) {
    const t = (b + 0.5) / BUCKETS;
    lineStyles.push(LINE_COLOR + t * 0.15 + ")");
    dotStyles.push(
      PARTICLE_COLOR +
        (0.3 + (MIN_RADIUS + t * (MAX_RADIUS - MIN_RADIUS)) * 0.15) +
        ")"
    );
  }

  const particles = [];
  const mouse = { x: -9999, y: -9999 };
  let width, height;

  function resize() {
    // Back the canvas at device resolution so dots and hairlines stay sharp
    // on HiDPI screens, then draw in CSS pixels as before.
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const oldWidth = width;
    const oldHeight = height;
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    for (const p of particles) {
      p.x *= width / oldWidth;
      p.y *= height / oldHeight;
    }
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function createParticle(x, y, speed) {
    const direction = Math.random() * TAU;
    const dx = Math.cos(direction);
    const dy = Math.sin(direction);
    const drift = 0.05 + Math.random() * 0.1;
    return {
      x, y,
      vx: dx * speed, vy: dy * speed,
      driftX: dx * drift, driftY: dy * drift,
      r: MIN_RADIUS + Math.random() * (MAX_RADIUS - MIN_RADIUS),
    };
  }

  function spawnConstellation(x, y) {
    for (let i = 0; i < CONSTELLATION_SIZE; i++) {
      const angle = Math.random() * TAU;
      const distance = Math.random() * CONSTELLATION_RADIUS;
      particles.push(createParticle(
        x + Math.cos(angle) * distance,
        y + Math.sin(angle) * distance,
        0.6
      ));
    }
    // Retire old click particles, keeping the ambient field intact.
    if (particles.length > MAX_PARTICLES) {
      particles.splice(PARTICLE_COUNT, particles.length - MAX_PARTICLES);
    }
  }

  function update(step) {
    const damping = 0.99 ** step;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];

      // Mouse repulsion
      const dx = p.x - mouse.x;
      const dy = p.y - mouse.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < MOUSE_RADIUS && dist > 0) {
        const force =
          ((MOUSE_RADIUS - dist) / MOUSE_RADIUS) * MOUSE_REPEL_FORCE * step;
        p.vx += (dx / dist) * force;
        p.vy += (dy / dist) * force;
      }

      // Only the impulse decays. Ambient drift continues at rest.
      p.vx *= damping;
      p.vy *= damping;
      p.x += (p.driftX + p.vx) * step;
      p.y += (p.driftY + p.vy) * step;

      // Wrap around edges
      if (p.x < -10) p.x = width + 10;
      else if (p.x > width + 10) p.x = -10;
      if (p.y < -10) p.y = height + 10;
      else if (p.y > height + 10) p.y = -10;
    }
  }

  function bucketOf(t) {
    const i = (t * BUCKETS) | 0;
    return i < 0 ? 0 : i >= BUCKETS ? BUCKETS - 1 : i;
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);

    const lines = new Array(BUCKETS);
    const dots = new Array(BUCKETS);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];

      const db = bucketOf((p.r - MIN_RADIUS) / (MAX_RADIUS - MIN_RADIUS));
      const dot = dots[db] || (dots[db] = new Path2D());
      // moveTo before arc keeps consecutive dots from being joined by a line.
      dot.moveTo(p.x + p.r, p.y);
      dot.arc(p.x, p.y, p.r, 0, TAU);

      // Only look forward, so each pair is considered once.
      for (let j = i + 1; j < particles.length; j++) {
        const p2 = particles[j];
        const ddx = p.x - p2.x;
        const ddy = p.y - p2.y;
        const d = ddx * ddx + ddy * ddy;
        if (d >= CONNECTION_DISTANCE_SQ) continue;

        const lb = bucketOf(1 - Math.sqrt(d) / CONNECTION_DISTANCE);
        const line = lines[lb] || (lines[lb] = new Path2D());
        line.moveTo(p.x, p.y);
        line.lineTo(p2.x, p2.y);
      }
    }

    ctx.lineWidth = 0.5;
    for (let l = 0; l < BUCKETS; l++) {
      if (!lines[l]) continue;
      ctx.strokeStyle = lineStyles[l];
      ctx.stroke(lines[l]);
    }

    for (let k = 0; k < BUCKETS; k++) {
      if (!dots[k]) continue;
      ctx.fillStyle = dotStyles[k];
      ctx.fill(dots[k]);
    }
  }

  function frame(time) {
    // Scale to 60 Hz and cap the jump after returning to a background tab.
    update(Math.min((time - lastTime) * 0.06, 3));
    lastTime = time;
    draw();
    frameId = requestAnimationFrame(frame);
  }

  function syncMotion() {
    cancelAnimationFrame(frameId);
    lastTime = performance.now();
    if (!motion.matches) frameId = requestAnimationFrame(frame);
  }

  window.addEventListener("resize", () => {
    resize();
    draw();
  });
  motion.addEventListener("change", syncMotion);

  document.addEventListener("mousemove", (event) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  });

  document.addEventListener("mouseleave", () => {
    mouse.x = mouse.y = -9999;
  });

  document.addEventListener("click", (event) => {
    if (motion.matches || event.target.closest("#card-container")) return;
    spawnConstellation(event.clientX, event.clientY);
  });

  resize();
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push(createParticle(Math.random() * width, Math.random() * height, 0));
  }
  draw();
  syncMotion();
})();

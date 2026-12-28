(() => {
  "use strict";

  const container = document.getElementById("card-container");
  const card = document.getElementById("card");
  const front = card.querySelector(".card-front");
  const back = card.querySelector(".card-back");
  const email = back.querySelector(".contact-link");
  const copyButton = back.querySelector(".copy-email-btn");
  const status = back.querySelector(".copy-status");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");

  back.querySelectorAll(".chip").forEach((chip, index) => {
    chip.style.setProperty("--index", index);
  });

  function resetTilt() {
    card.style.removeProperty("--mx");
    card.style.removeProperty("--my");
    card.style.removeProperty("--edge-hue");
  }

  // Measure the stationary container, even when the tilted face extends beyond it.
  container.addEventListener("pointermove", (event) => {
    if (front.inert || motion.matches || event.pointerType === "touch") return;

    const rect = container.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    card.style.setProperty("--mx", x);
    card.style.setProperty("--my", y);
    card.style.setProperty("--edge-hue", Math.atan2(y - 0.5, x - 0.5) + "rad");
  });

  container.addEventListener("pointerleave", resetTilt);
  container.addEventListener("pointercancel", resetTilt);
  motion.addEventListener("change", resetTilt);

  container.addEventListener("click", (event) => {
    if (event.target.closest("a, .copy-email-btn, .copy-status")) return;

    resetTilt();
    const showBack = back.inert;
    front.inert = showBack;
    back.inert = !showBack;
    if (event.target.closest(".flip-hint")) {
      const visibleFace = showBack ? back : front;
      visibleFace.querySelector(".flip-hint").focus({ preventScroll: true });
    }
  });

  let feedbackTimer;
  copyButton.addEventListener("click", async () => {
    copyButton.classList.remove("copied");
    status.textContent = "";
    try {
      await navigator.clipboard.writeText(email.textContent.trim());
      copyButton.classList.add("copied");
      status.textContent = "Copied";
    } catch {
      window.getSelection().selectAllChildren(email);
      status.textContent = "Email selected. Copy manually.";
    }
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      copyButton.classList.remove("copied");
      status.textContent = "";
    }, 2500);
  });
})();

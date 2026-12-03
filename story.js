const motion = matchMedia("(prefers-reduced-motion: no-preference)");

if ("IntersectionObserver" in window && motion.matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      entry.target.classList.toggle("is-entering", entry.intersectionRatio >= 0.22);
    }
  }, { threshold: 0.22 });

  for (const scene of document.querySelectorAll(".story-scene")) observer.observe(scene);
}

export function mountGuide(store, exampleRegion) {
  const guide = document.querySelector(".guided-features");
  const steps = Array.from(guide.querySelectorAll("[data-guide]"));
  const guidedLayout = matchMedia("(min-width: 60.01rem) and (min-height: 741px)");
  let manual = !["", "#top", "#wave-scene", "#guided-features"].includes(location.hash);
  let frame;

  function render() {
    frame = undefined;
    if (manual || !guidedLayout.matches) return;
    const middle = innerHeight * 0.5;
    const active = steps.reduce((best, step) =>
      Math.abs(step.getBoundingClientRect().top + step.offsetHeight / 2 - middle)
      < Math.abs(best.getBoundingClientRect().top + best.offsetHeight / 2 - middle) ? step : best);
    const rect = guide.getBoundingClientRect();
    if (rect.top > middle || rect.bottom < middle) return;
    const mode = active.dataset.guide;
    steps.forEach(step => step.classList.toggle("is-current", step === active));
    guide.classList.toggle("guide-prices", mode === "price");
    if (mode === "all") store.set({ featureBounds: null });
    if (mode === "example" || mode === "price") store.set({ featureBounds: exampleRegion });
  }

  function schedule() {
    if (frame === undefined) frame = requestAnimationFrame(render);
  }
  document.querySelector("#dashboard").addEventListener("pointerdown", event => {
    if (event.target.closest(".guided-chart, button, select, input")) manual = true;
  }, { capture: true });
  document.querySelector("#dashboard").addEventListener("keydown", () => { manual = true; }, { capture: true });
  for (const target of ["#selection-strip", ".exhibit-nav"]) {
    document.querySelector(target).addEventListener("click", () => { manual = true; }, { capture: true });
  }
  document.querySelector("#replay-guide").addEventListener("click", () => {
    manual = false;
    store.reset();
    if (!guidedLayout.matches) {
      store.set({ featureBounds: exampleRegion });
      document.querySelector("#image-features").scrollIntoView();
      return;
    }
    steps[0].scrollIntoView({ behavior: motion.matches ? "smooth" : "auto", block: "center" });
    schedule();
  });
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  schedule();
}

const nav = document.querySelector(".exhibit-nav");
const selection = document.querySelector("#selection-strip");
new ResizeObserver(() => {
  document.documentElement.style.setProperty("--nav-height", `${nav.offsetHeight}px`);
  document.documentElement.style.setProperty("--selection-height", `${selection.offsetHeight}px`);
}).observe(nav);
new ResizeObserver(() => {
  document.documentElement.style.setProperty("--selection-height", `${selection.offsetHeight}px`);
}).observe(selection);

const links = Array.from(nav.querySelectorAll("a"));
if ("IntersectionObserver" in window) {
  const chapters = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const link of links) {
        if (link.hash === `#${entry.target.id}`) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }
  }, { rootMargin: "-20% 0px -55% 0px" });
  for (const link of links) chapters.observe(document.querySelector(link.hash));
}

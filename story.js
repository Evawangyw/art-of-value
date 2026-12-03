const motion = matchMedia("(prefers-reduced-motion: no-preference)");

if ("IntersectionObserver" in window && motion.matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      entry.target.classList.toggle("is-entering", entry.intersectionRatio >= 0.22);
    }
  }, { threshold: 0.22 });

  for (const scene of document.querySelectorAll(".story-scene")) observer.observe(scene);
}

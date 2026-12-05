export const d3 = window.d3;
export const count = new Intl.NumberFormat("en");
export const euro = new Intl.NumberFormat("en", {
  style: "currency", currency: "EUR", trailingZeroDisplay: "stripIfInteger",
});
export const periodLabel = period => period === "unknown" ? "Unknown decade" : `${period}s`;

export function responsivePlot(container, draw) {
  let current;
  let lastWidth;
  let lastViewportHeight;
  function render() {
    const width = container.clientWidth;
    if (width > 0 && current) {
      lastWidth = width;
      lastViewportHeight = window.innerHeight;
      draw(width, ...current);
    }
  }
  new ResizeObserver(() => {
    if (container.clientWidth !== lastWidth) render();
  }).observe(container);
  window.addEventListener("resize", () => {
    if (window.innerHeight !== lastViewportHeight) render();
  });
  return (...args) => {
    current = args;
    render();
  };
}

export function addTitle(selection, label) {
  selection.append("title").text(label);
}

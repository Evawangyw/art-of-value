import { d3, count, periodLabel, responsivePlot } from "./chartUtils.js";

export function createTreemap(container, periods, colors, setFilters) {
  const plot = container.querySelector(".treemap");
  const detail = container.querySelector("#composition-detail");
  const select = container.querySelector("#period-filter");
  for (const period of periods) select.append(new Option(periodLabel(period), period));
  select.addEventListener("change", () => {
    const { value } = select;
    setFilters({ period: value === "" ? null : value === "unknown" ? value : Number(value) });
  });

  function describe({ period, technique, total }) {
    return `${periodLabel(period)} · ${technique} · ${count.format(total)} records`;
  }

  const draw = responsivePlot(plot, (width, groups, state) => {
    const height = Math.min(width < 500 ? 340 : 448, Math.max(260, Math.round(window.innerHeight * 0.48)));
    plot.style.height = `${height}px`;
    const root = d3.hierarchy({ children: groups }).sum(d => d.total ?? 0)
      .sort((a, b) => b.value - a.value);
    d3.treemap().size([width, height]).paddingInner(node => node.depth === 0 ? 5 : 2)
      .paddingOuter(node => node.depth === 1 ? 2 : 0)
      .paddingTop(node => node.depth === 1 && node.value / root.value > 0.025 ? 22 : 2)
      .round(true)(root);

    function place(selection, left, top) {
      selection.style("left", d => `${d.x0 - left(d)}px`).style("top", d => `${d.y0 - top(d)}px`)
        .style("width", d => `${Math.max(0, d.x1 - d.x0)}px`).style("height", d => `${Math.max(0, d.y1 - d.y0)}px`);
    }

    const panels = d3.select(plot).selectAll(".period-tile").data(root.children ?? [], d => d.data.period)
      .join(enter => {
        const panel = enter.append("div").attr("class", "period-tile");
        panel.append("span").attr("class", "period-label");
        return panel;
      });
    place(panels, () => 0, () => 0);
    panels.select(".period-label")
      .text(d => d.value / root.value > 0.025 && d.x1 - d.x0 >= 72 && d.y1 - d.y0 >= 26
        ? periodLabel(d.data.period) : "");
    const tiles = panels.selectAll("button").data(group => group.children, d => d.data.code)
      .join("button").attr("type", "button").attr("class", "technique-tile");
    place(tiles, d => d.parent.x0, d => d.parent.y0);
    tiles.attr("hidden", d => d.x1 - d.x0 < 2 || d.y1 - d.y0 < 2 ? true : null)
      .attr("aria-label", d => describe(d.data)).attr("title", d => describe(d.data))
      .attr("aria-pressed", d => state.period === d.data.period && state.techniqueCode === d.data.code)
      .classed("is-muted", d => (state.period !== null && state.period !== d.data.period)
        || (state.techniqueCode !== null && state.techniqueCode !== d.data.code))
      .style("--tile-color", d => colors.get(d.data.code))
      .text(d => d.x1 - d.x0 > 68 && d.y1 - d.y0 > 21 ? d.data.technique : "")
      .on("click", (_, { data }) => setFilters(state.period === data.period && state.techniqueCode === data.code
        ? { period: null, techniqueCode: null } : { period: data.period, techniqueCode: data.code }))
      .on("focus pointerenter", (_, { data }) => { detail.textContent = describe(data); })
      .on("blur pointerleave", () => { detail.textContent = plot.dataset.summary; });
  });

  return (state, { composition }) => {
    select.value = state.period ?? "";
    const groups = Array.from(d3.rollup(composition, rows => ({
      period: rows[0].creationDecade ?? "unknown",
      technique: rows[0].technique,
      code: rows[0].techniqueCode,
      total: rows.length,
    }), d => d.creationDecade ?? "unknown", d => d.techniqueCode),
    ([period, techniques]) => ({ period, children: Array.from(techniques.values()) }));
    const focus = groups.find(group => group.period === state.period)?.children
      .find(tile => tile.code === state.techniqueCode);
    plot.dataset.summary = focus ? describe(focus) : composition.length
      ? `${count.format(composition.length)} records in the composition map`
      : "No records match the current artist and feature region.";
    detail.textContent = plot.dataset.summary;
    plot.hidden = groups.length === 0;
    draw(groups, state);
  };
}

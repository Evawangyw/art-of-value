import { d3, euro, count } from "./chartUtils.js";
import { deriveCohorts } from "./summaries.js";

export function createPriceRanking(container, records, key, setFilters, colors) {
  const list = container.querySelector(".ranking-list");
  const note = container.querySelector(".ranking-note");
  const artistView = key === "artistCode";
  const labelKey = artistView ? "artist" : "technique";

  return state => {
    // Retain peer groups so selecting one row does not erase the comparison.
    const cohorts = deriveCohorts(records, { ...state, [key]: null });
    function summarize(rows) {
      return d3.rollup(rows, group => {
        const prices = group.map(d => d.priceEur).filter(price => Number.isFinite(price) && price > 0).sort(d3.ascending);
        return { label: group[0][labelKey], n: prices.length, median: d3.quantileSorted(prices, 0.5) };
      }, d => d[key]);
    }
    const reference = summarize(cohorts.reference);
    const selected = summarize(cohorts.selected);
    let entries = Array.from(reference, ([code, ref]) => ({ code, ref, selected: selected.get(code) }))
      .sort((a, b) => b.ref.n - a.ref.n || a.ref.label.localeCompare(b.ref.label));
    if (artistView) {
      const extra = entries.find(d => d.code === state[key]);
      entries = entries.slice(0, 15);
      if (extra && !entries.includes(extra)) entries.push(extra);
    }
    entries.sort((a, b) => (b.selected?.median ?? b.ref.median ?? 0) - (a.selected?.median ?? a.ref.median ?? 0));
    const maximum = d3.max(entries, d => Math.max(d.ref.median ?? 0, d.selected?.median ?? 0)) || 1;
    note.textContent = artistView
      ? "Shows the 15 artists with the most eligible records, plus the selected artist when available. Ordered by selected median, falling back to reference median."
      : "Techniques ordered by selected median, falling back to reference median.";
    const buttons = d3.select(list).selectAll("button").data(entries, d => d.code).join("button")
      .attr("type", "button").attr("class", "ranking-row")
      .attr("aria-pressed", d => d.code === state[key])
      .on("click", (_, d) => setFilters({ [key]: state[key] === d.code ? null : d.code }));
    buttons.each(function (entry) {
      const button = d3.select(this);
      button.selectAll("*").remove();
      button.append("span").attr("class", "ranking-name").text(entry.ref.label);
      const rail = button.append("span").attr("class", "ranking-rail").attr("aria-hidden", "true");
      rail.append("span").attr("class", "ranking-reference").style("width", `${100 * (entry.ref.median ?? 0) / maximum}%`);
      rail.append("span").attr("class", "ranking-selected").style("width", `${100 * (entry.selected?.median ?? 0) / maximum}%`)
        .style("background", artistView ? "#a12456" : colors.get(entry.code));
      button.append("span").attr("class", "ranking-values")
        .text(`${entry.selected?.median == null ? "—" : euro.format(entry.selected.median)} / ${entry.ref.median == null ? "—" : euro.format(entry.ref.median)}`);
      button.append("span").attr("class", "ranking-count")
        .text(`n = ${count.format(entry.selected?.n ?? 0)} / ${count.format(entry.ref.n)}`);
    });
    container.querySelector(".ranking-empty").hidden = entries.length > 0;
  };
}

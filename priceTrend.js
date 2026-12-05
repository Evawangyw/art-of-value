import { d3, count, euro, periodLabel, responsivePlot, addTitle } from "./chartUtils.js";

const minimum = 5;
const share = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

function decadeStats(rows) {
  const artists = d3.rollup(rows, group => group.length, d => d.artistCode);
  const prices = rows.map(d => d.priceEur).filter(Number.isFinite);
  const [topCode, topCount] = d3.greatest(artists, ([, total]) => total);
  return {
    n: rows.length, priced: prices.length, artists: artists.size,
    topArtist: rows.find(d => d.artistCode === topCode).artist,
    concentration: topCount / rows.length,
    median: prices.length >= minimum ? d3.median(prices) : null,
  };
}

export function createPriceTrend(container, periods, setFilters) {
  const decades = periods.filter(period => period !== "unknown");
  const plot = container.querySelector(".plot");
  const svg = d3.select(plot.querySelector("svg"));
  const select = container.querySelector("#trend-decade");
  const detail = container.querySelector("#trend-detail");
  const coverage = container.querySelector("#trend-coverage");
  for (const period of periods) select.append(new Option(periodLabel(period), period));

  let inspected;
  let rows;
  function renderDetail() {
    const row = rows.find(d => String(d.period) === String(inspected));
    if (!row) return;
    select.value = row.period;
    detail.replaceChildren(...["reference", "selected"].map(key => {
      const stat = row[key];
      const line = document.createElement("span");
      const label = key === "reference" ? "Reference" : "Selected profile";
      const median = row.period !== "unknown" && stat?.median != null ? ` · median ${euro.format(stat.median)}` : "";
      line.textContent = stat
        ? `${label} · ${count.format(stat.n)} records · ${count.format(stat.artists)} artists · ${stat.topArtist} accounts for ${share.format(stat.concentration)}${median}`
        : `${label} · 0 records`;
      return line;
    }));
  }
  select.addEventListener("change", () => {
    inspected = select.value;
    renderDetail();
  });

  const draw = responsivePlot(plot, (width, state, dated) => {
    if (!decades.length) return;
    const height = Math.min(width < 500 ? 265 : 320, Math.max(230, Math.round(window.innerHeight * 0.38)));
    const left = 57, right = width - 24, top = 14, bottom = height - 51;
    const x = d3.scalePoint().domain(decades).range([left, right]).padding(0.35);
    const max = d3.max(dated, d => Math.max(d.reference?.median ?? 0, d.selected?.median ?? 0));
    const y = d3.scaleLinear().domain([0, max || 100]).nice(5).range([bottom, top]);
    const every = Math.max(1, Math.ceil(decades.length / Math.max(2, Math.floor((right - left) / 61))));
    const ticks = decades.filter((_, index) => index % every === 0);

    svg.attr("viewBox", `0 0 ${width} ${height}`).selectAll("*").remove();
    if (decades.includes(state.period)) {
      const half = x.step() / 2;
      const start = Math.max(left, x(state.period) - half);
      svg.append("rect").attr("class", "trend-focus").attr("x", start).attr("y", top)
        .attr("width", Math.min(right, x(state.period) + half) - start).attr("height", bottom - top);
    }
    svg.append("g").attr("class", "grid trend-y").attr("transform", `translate(${left},0)`)
      .call(d3.axisLeft(y).ticks(5).tickSize(left - right).tickFormat(d => euro.format(d)))
      .call(g => g.select(".domain").remove());
    svg.append("g").attr("transform", `translate(0,${bottom})`)
      .call(d3.axisBottom(x).tickValues(ticks).tickFormat(periodLabel));
    svg.append("text").attr("x", (left + right) / 2).attr("y", height - 8)
      .attr("class", "axis-caption").attr("text-anchor", "middle").text("Creation decade");

    for (const key of ["reference", "selected"]) {
      const line = d3.line().defined(d => d[key]?.median != null)
        .x(d => x(d.period)).y(d => y(d[key].median));
      const group = svg.append("g").attr("class", `trend-series trend-series--${key}`);
      group.append("path").datum(dated).attr("d", line);
      const marks = group.selectAll("circle").data(dated.filter(d => d[key]?.median != null)).join("circle")
        .attr("cx", d => x(d.period)).attr("cy", d => y(d[key].median)).attr("r", key === "selected" ? 3.5 : 4.5);
      addTitle(marks, d => `${periodLabel(d.period)} · ${key} · ${euro.format(d[key].median)}`);
    }

    // Decade-wide hit areas keep narrow marks easy to inspect and select.
    svg.append("g").selectAll("rect").data(dated).join("rect")
      .attr("class", "trend-target").attr("x", d => Math.max(left, x(d.period) - x.step() / 2))
      .attr("width", d => Math.min(right, x(d.period) + x.step() / 2) - Math.max(left, x(d.period) - x.step() / 2))
      .attr("y", top).attr("height", bottom - top)
      .on("pointerenter", (_, d) => {
        inspected = d.period;
        renderDetail();
      })
      .on("click", (_, d) => setFilters({ period: state.period === d.period ? null : d.period }));
  });

  let previousPeriod;
  return (state, { periodReference, periodSelected }) => {
    const [reference, selected] = [periodReference, periodSelected].map(records =>
      d3.rollup(records, decadeStats, d => d.creationDecade ?? "unknown"));
    rows = periods.map(period => ({ period, reference: reference.get(period), selected: selected.get(period) }));
    const dated = rows.filter(d => d.period !== "unknown");
    if (state.period !== null && state.period !== previousPeriod) inspected = state.period;
    inspected ??= d3.greatest(dated, d => d.selected?.n ?? 0)?.period ?? periods[0];
    previousPeriod = state.period;
    container.querySelector(".plot-empty").hidden = dated.some(d => d.selected?.median != null);
    const overlap = state.featureBounds === null ? "The two series overlap across the full feature range. " : "";
    coverage.textContent = `${overlap}Gaps indicate fewer than ${minimum} priced records in a decade. The trend excludes ${count.format(selected.get("unknown")?.n ?? 0)} selected and ${count.format(reference.get("unknown")?.n ?? 0)} reference records with unknown dates.`;
    renderDetail();
    draw(state, dated);
  };
}

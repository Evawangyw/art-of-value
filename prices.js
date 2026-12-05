import { d3, count, euro, responsivePlot, addTitle } from "./chartUtils.js";

function priceStats(records) {
  const prices = records.map(d => d.priceEur).filter(price => Number.isFinite(price) && price > 0)
    .sort(d3.ascending);
  if (!prices.length) return null;
  const [q1, median, q3] = [0.25, 0.5, 0.75].map(p => d3.quantileSorted(prices, p));
  const spread = 1.5 * (q3 - q1);
  const low = d3.bisectLeft(prices, q1 - spread);
  const high = d3.bisectRight(prices, q3 + spread) - 1;
  return {
    n: prices.length, q1, median, q3, lower: prices[low], upper: prices[high],
    outliers: [...new Set([...prices.slice(0, low), ...prices.slice(high + 1)])],
    outlierCount: low + prices.length - high - 1,
  };
}

export function createPrices(container, records, techniques, colors) {
  const plot = container.querySelector(".plot");
  const svg = d3.select(plot.querySelector("svg"));
  const table = d3.select(container.querySelector(".table-wrap")).append("table");
  const headings = ["Technique / cohort", "Priced n", "Median", "Middle 50%", "Whiskers", "Outliers"];
  table.append("thead").append("tr").selectAll("th").data(headings).join("th")
    .attr("scope", "col").text(d => d);
  const tbody = table.append("tbody");
  const domain = d3.extent(records, d => d.priceEur > 0 ? d.priceEur : undefined);
  const draw = responsivePlot(plot, (width, rows) => {
    const rowHeight = Math.min(51, Math.max(34, Math.round(window.innerHeight * 0.047)));
    const bottom = rows.length * rowHeight;
    const height = bottom + 55;
    const x = d3.scaleLog().domain(domain).nice().range([12, width - 26]);
    const ticks = x.ticks().filter(value => Number.isInteger(Math.log10(value)));

    svg.attr("viewBox", `0 0 ${width} ${height}`).selectAll("*").remove();
    svg.append("g").attr("class", "grid").selectAll("line").data(ticks).join("line")
      .attr("x1", x).attr("x2", x).attr("y2", bottom);
    svg.append("g").attr("class", "price-axis").attr("transform", `translate(0,${bottom})`)
      .call(d3.axisBottom(x).tickValues(ticks).tickFormat(d => `€${d3.format("~s")(d)}`));
    svg.append("text").attr("x", width / 2).attr("y", height - 5).attr("text-anchor", "middle")
      .attr("class", "axis-caption").text("Recorded sale price · log scale");

    const groups = svg.selectAll(".price-row").data(rows).join("g")
      .attr("class", "price-row").attr("transform", (_, i) => `translate(0,${i * rowHeight})`);
    groups.append("rect").attr("x", 0).attr("y", 1).attr("width", width).attr("height", 20)
      .attr("class", "price-label-back");
    groups.append("text").attr("x", 2).attr("y", 15).attr("class", "plot-label").text(d => d.label);
    groups.append("text").attr("x", width - 2).attr("y", 15).attr("text-anchor", "end")
      .attr("class", "plot-count").text(d => `${count.format(d.selected?.n ?? 0)} / ${count.format(d.reference?.n ?? 0)}`);

    groups.each(function (row) {
      for (const [key, y] of [["reference", rowHeight * 0.53], ["selected", rowHeight * 0.8]]) {
        const stats = row[key];
        if (!stats) continue;
        const { q1, q3, median, lower, upper, outliers } = stats;
        const color = key === "selected" ? colors.get(row.code) : "#66594e";
        const marks = d3.select(this).append("g").attr("stroke", color);
        marks.append("line").attr("x1", x(lower)).attr("x2", x(upper)).attr("y1", y).attr("y2", y);
        marks.selectAll(".cap").data([lower, upper]).join("line")
          .attr("x1", x).attr("x2", x).attr("y1", y - 4).attr("y2", y + 4);
        marks.append("rect").attr("x", x(q1)).attr("width", Math.max(1, x(q3) - x(q1)))
          .attr("y", y - 5).attr("height", 10).attr("rx", 1)
          .attr("fill", key === "selected" ? color : "var(--panel)").attr("fill-opacity", key === "selected" ? 0.56 : 1);
        marks.append("line").attr("x1", x(median)).attr("x2", x(median))
          .attr("y1", y - 5).attr("y2", y + 5).attr("stroke", "var(--ink)").attr("stroke-width", 1.5);
        marks.selectAll("circle").data(outliers).join("circle").attr("cx", x).attr("cy", y).attr("r", 1.6)
          .attr("fill", key === "selected" ? color : "var(--panel)").attr("stroke-opacity", 0.55);
        addTitle(marks, `${row.label} · ${key} · median ${euro.format(median)} · ${count.format(stats.n)} priced records`);
      }
    });
  });

  return ({ reference, selected }) => {
    const groups = [reference, selected].map(rows => d3.rollup(rows, priceStats, d => d.techniqueCode));
    const rows = techniques.map(technique => ({
      ...technique, reference: groups[0].get(technique.code), selected: groups[1].get(technique.code),
    }));
    container.querySelector(".plot-empty").hidden = selected.some(d => d.priceEur > 0);
    draw(rows);
    const tableRows = rows.flatMap(row => ["Reference", "Selected"].map(label => {
      const stats = row[label.toLowerCase()];
      return [`${row.label} · ${label}`, count.format(stats?.n ?? 0),
        stats ? euro.format(stats.median) : "—",
        stats ? `${euro.format(stats.q1)}–${euro.format(stats.q3)}` : "—",
        stats ? `${euro.format(stats.lower)}–${euro.format(stats.upper)}` : "—",
        count.format(stats?.outlierCount ?? 0)];
    }));
    tbody.selectAll("tr").data(tableRows).join("tr").selectAll("td").data(d => d).join("td").text(d => d);
  };
}

import { createPriceRanking } from "./priceRanking.js";
import { mountGuide } from "./story.js";
import { createFeatureMap } from "./featureMap.js";
import { createContributorNetwork, byLabel } from "./network.js";
import { createTreemap } from "./treemap.js";
import { createPrices } from "./prices.js";
import { createPriceTrend } from "./priceTrend.js";
import { createDashboardState } from "./state.js";
import { deriveCohorts, summarizeCohort, summarizeContributors } from "./summaries.js";

const exampleRegion = { colorMin: 100, colorMax: 125, entropyMin: 6, entropyMax: 6.5 };
const number = new Intl.NumberFormat("en");
const featureNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
const euros = new Intl.NumberFormat("en", {
  style: "currency",
  currency: "EUR",
  trailingZeroDisplay: "stripIfInteger",
});

const byId = id => document.getElementById(id);

function formatRegion(bounds) {
  if (!bounds) return "Full feature range";
  return `Colorfulness ${featureNumber.format(bounds.colorMin)}–${featureNumber.format(bounds.colorMax)} · SVD entropy ${featureNumber.format(bounds.entropyMin)}–${featureNumber.format(bounds.entropyMax)}`;
}

function renderSummary(summary, region, referenceCount, colors) {
  const { count, artistCount, techniqueCount, median, p10, p90, techniques } = summary;
  const medianLabel = median === null ? "—" : euros.format(median);
  const rangeLabel = p10 === null ? "—" : `${euros.format(p10)}–${euros.format(p90)}`;
  byId("cohort-context").textContent = region;
  byId("record-count").textContent = number.format(count);
  byId("artist-count").textContent = number.format(artistCount);
  byId("technique-count").textContent = number.format(techniqueCount);
  byId("median-price").textContent = medianLabel;
  byId("price-range").textContent = rangeLabel;
  byId("empty-cohort").hidden = count > 0;
  byId("cohort-techniques").hidden = count === 0;
  byId("price-note").hidden = median === null;

  const items = techniques.slice(0, 3).map(({ label, code, count: techniqueCount }) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const total = document.createElement("span");
    const bar = document.createElement("span");

    name.textContent = label;
    total.textContent = number.format(techniqueCount);
    bar.className = "technique-bar";
    bar.style.setProperty("--technique-color", colors.get(code));
    bar.setAttribute("aria-hidden", "true");
    // Use a common scale so bar lengths indicate shares of the cohort.
    bar.style.setProperty("--share", `${100 * techniqueCount / count}%`);
    item.append(name, total, bar);
    return item;
  });
  byId("technique-list").replaceChildren(...items);

  return count === 0
    ? "No records match this selection."
    : `${number.format(count)} of ${number.format(referenceCount)} eligible records, ${number.format(artistCount)} artists, ${number.format(techniqueCount)} techniques. Median sale price ${medianLabel}. Middle 80% ${rangeLabel}.`;
}

function mountDashboard(records) {
  const dashboard = byId("dashboard");
  const store = createDashboardState();
  const boundsForm = byId("feature-bounds");
  const includeRepeats = byId("include-repeats");
  const clearRegion = byId("clear-region");
  const reset = byId("reset-dashboard");
  const fields = Object.fromEntries(Array.from(boundsForm.querySelectorAll("input"),
    field => [field.name, field]));

  dashboard.hidden = false;
  const featureMap = createFeatureMap(byId("feature-map"), records,
    featureBounds => store.set({ featureBounds }));
  const contributorTotals = summarizeContributors(records);
  const techniques = Array.from(contributorTotals.techniques.values()).sort(byLabel);
  const colors = new Map(techniques.map(({ code }, index) => [code, window.d3.schemeTableau10[index]]));
  const periods = Array.from(new Set(records.map(record => record.creationDecade ?? "unknown")))
    .sort((a, b) => Number(a === "unknown") - Number(b === "unknown") || a - b);
  const renderContributorNetwork = createContributorNetwork(byId("contributors"), contributorTotals, store.set, colors);
  const renderTreemap = createTreemap(byId("composition"), periods, colors, store.set);
  const renderPrices = createPrices(byId("prices"), records, techniques, colors);
  const renderPriceTrend = createPriceTrend(byId("price-trend"), periods, store.set);
  const renderArtistPrices = createPriceRanking(byId("artist-prices"), records, "artistCode", store.set, colors);
  const renderTechniquePrices = createPriceRanking(byId("technique-prices"), records, "techniqueCode", store.set, colors);
  mountGuide(store, exampleRegion);
  const { color, entropy } = featureMap.limits;
  const fullRange = {
    colorMin: color[0], colorMax: color[1], entropyMin: entropy[0], entropyMax: entropy[1],
  };

  for (const [key, field] of Object.entries(fields)) {
    const [min, max] = key.startsWith("color") ? color : entropy;
    field.min = min;
    field.max = max;
    field.addEventListener("input", () => {
      fields.colorMax.setCustomValidity("");
      fields.entropyMax.setCustomValidity("");
    });
  }

  boundsForm.addEventListener("submit", event => {
    event.preventDefault();
    const featureBounds = Object.fromEntries(Object.entries(fields)
      .map(([key, field]) => [key, field.valueAsNumber]));
    const { colorMin, colorMax, entropyMin, entropyMax } = featureBounds;
    if (colorMin >= colorMax) fields.colorMax.setCustomValidity("Enter a maximum greater than the minimum.");
    if (entropyMin >= entropyMax) fields.entropyMax.setCustomValidity("Enter a maximum greater than the minimum.");
    if (boundsForm.reportValidity()) store.set({ featureBounds });
  });

  byId("example-region").addEventListener("click", () => store.set({ featureBounds: exampleRegion }));
  clearRegion.addEventListener("click", () => store.set({ featureBounds: null }));
  reset.addEventListener("click", () => store.reset());
  includeRepeats.addEventListener("change", () => store.set({ includeRepeats: includeRepeats.checked }));

  let frame;
  let announcementTimer;

  function render(state) {
    const { featureBounds, artistCode, techniqueCode, period } = state;
    const cohorts = deriveCohorts(records, state);
    featureMap.render(featureBounds, cohorts);
    renderContributorNetwork(state, cohorts);
    const region = formatRegion(featureBounds);
    byId("network-region").textContent = region;
    const contributors = [
      contributorTotals.artists.get(artistCode)?.label,
      contributorTotals.techniques.get(techniqueCode)?.label,
      period === "unknown" ? "Unknown creation decade" : period === null ? null : `${period}s`,
    ].filter(Boolean);
    const contributorLabel = byId("cohort-contributors");
    contributorLabel.textContent = contributors.join(" · ");
    contributorLabel.hidden = contributors.length === 0;

    for (const [key, field] of Object.entries(fields)) {
      field.setCustomValidity("");
      field.value = (featureBounds ?? fullRange)[key];
    }
    includeRepeats.checked = state.includeRepeats;
    clearRegion.disabled = featureBounds === null;
    reset.disabled = featureBounds === null && artistCode === null
      && techniqueCode === null && period === null && state.includeRepeats;

    const isFiltered = featureBounds !== null || cohorts.selected.length !== records.length;
    const hasContext = !isFiltered || cohorts.reference.length > cohorts.selected.length;
    byId("context-legend").hidden = !hasContext;
    byId("context-label").textContent = isFiltered ? "Eligible records before brushing" : "All records";
    byId("selected-legend").hidden = !isFiltered;
    const announcement = renderSummary(summarizeCohort(cohorts.selected), region, cohorts.reference.length, colors);
    clearTimeout(announcementTimer);
    announcementTimer = setTimeout(() => {
      byId("cohort-announcement").textContent = announcement;
    }, 220);

    byId("selection-strip").hidden = false;
    byId("selection-count").textContent = `${number.format(cohorts.selected.length)} ${cohorts.selected.length === 1 ? "record" : "records"}`;
    const chips = [
      ["featureBounds", featureBounds ? region : null],
      ["artistCode", contributorTotals.artists.get(artistCode)?.label],
      ["techniqueCode", contributorTotals.techniques.get(techniqueCode)?.label],
      ["period", period === null ? null : period === "unknown" ? "Unknown decade" : `${period}s`],
      ["includeRepeats", state.includeRepeats ? null : "Exact repeats excluded"],
    ].filter(([, label]) => label).map(([key, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${label} ×`;
      button.setAttribute("aria-label", `Clear ${label}`);
      button.addEventListener("click", () => store.set({ [key]: key === "includeRepeats" ? true : null }));
      return button;
    });
    byId("selection-chips").replaceChildren(...chips);
    renderArtistPrices(state);
    renderTechniquePrices(state);
    renderTreemap(state, cohorts);
    renderPrices(cohorts);
    renderPriceTrend(state, cohorts);
  }

  store.subscribe(() => {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      render(store.get());
    });
  });
  render(store.get());
}

async function start() {
  const status = byId("load-status");
  try {
    const response = await fetch("./data/records.json");
    if (!response.ok) throw new Error(`Records request returned ${response.status}`);
    const records = await response.json();
    if (!Array.isArray(records) || records.length === 0) throw new Error("The records file is empty.");
    mountDashboard(records);
    status.hidden = true;
    const anchor = document.getElementById(window.location.hash.slice(1));
    if (anchor && byId("dashboard").contains(anchor)) anchor.scrollIntoView();
  } catch (error) {
    byId("dashboard").hidden = true;
    status.textContent = window.location.protocol === "file:"
      ? "Open the dashboard through a local web server to load the records."
      : "The auction records could not be displayed. Reload the page to try again.";
    console.error(error);
  }
}

start();

import { summarizeContributors } from "./summaries.js";

const d3 = window.d3;
const artistLimit = 20;
const number = new Intl.NumberFormat("en");
const names = new Intl.Collator("en", { numeric: true });
const byLabel = (a, b) => names.compare(a.label, b.label) || a.code - b.code;

export function createContributorNetwork(container, totals, setFilters) {
  const rankedArtists = Array.from(totals.artists.values()).sort((a, b) =>
    b.count - a.count || byLabel(a, b));
  const featuredArtists = rankedArtists.slice(0, artistLimit);
  const featuredCodes = new Set(featuredArtists.map(artist => artist.code));
  const techniques = Array.from(totals.techniques.values()).sort(byLabel);
  const colors = new Map(techniques.map(({ code }, index) => [code, d3.schemeTableau10[index]]));
  const recordCount = d3.sum(rankedArtists, artist => artist.count);
  const circleDiameter = d3.scaleSqrt()
    .domain([0, d3.max(rankedArtists, artist => artist.count)])
    .range([0, 24]);
  const linkWidth = d3.scaleSqrt()
    .domain([0, d3.max(totals.links.values(), link => link.count)])
    .range([0.7, 11]);
  const linkPath = d3.linkHorizontal();

  const artistFilter = container.querySelector("#artist-filter");
  const techniqueFilter = container.querySelector("#technique-filter");
  const clear = container.querySelector("#clear-contributors");
  const coverage = container.querySelector("#network-coverage");
  const plot = container.querySelector(".network-plot");
  const artistList = d3.select(plot.querySelector(".network-artists"));
  const techniqueList = d3.select(plot.querySelector(".network-techniques"));
  const svg = d3.select(plot.querySelector("svg"));
  const contextLinks = svg.append("g").attr("class", "network-context-links");
  const cohortLinks = svg.append("g").attr("class", "network-cohort-links");

  let extraCode;
  let currentState;
  let pointerNode;
  let focusedNode;
  let visibleLinks;

  for (const [select, key, entries] of [
    [artistFilter, "artistCode", rankedArtists.slice().sort(byLabel)],
    [techniqueFilter, "techniqueCode", techniques],
  ]) {
    for (const { code, label } of entries) select.append(new Option(label, code));
    select.addEventListener("change", () => {
      setFilters({ [key]: select.value === "" ? null : Number(select.value) });
    });
  }

  clear.addEventListener("click", () => setFilters({ artistCode: null, techniqueCode: null }));

  function highlightLinks() {
    const [key, code] = pointerNode ?? focusedNode ?? [];
    svg.selectAll(".network-link").classed("is-muted", link => key && link[key] !== code);
  }

  function joinNodes(list, entries, key) {
    return list.selectAll("li").data(entries, entry => entry.code).join(enter => {
      const items = enter.append("li");
      const buttons = items.append("button")
        .attr("type", "button")
        .attr("class", "network-node")
        .on("click", (_, entry) => {
          setFilters({ [key]: currentState[key] === entry.code ? null : entry.code });
        })
        .on("pointerenter", (_, entry) => {
          pointerNode = [key, entry.code];
          highlightLinks();
        })
        .on("pointerleave", () => {
          pointerNode = null;
          highlightLinks();
        })
        .on("focus", (_, entry) => {
          focusedNode = [key, entry.code];
          highlightLinks();
        })
        .on("blur", () => {
          focusedNode = null;
          highlightLinks();
        });

      const marker = buttons.append("span")
        .attr("class", "network-marker")
        .attr("aria-hidden", "true");
      if (key === "artistCode") {
        marker.append("span").attr("class", "network-marker-cohort");
      } else {
        marker.style("--node-color", entry => colors.get(entry.code));
      }
      buttons.append("span").attr("class", "network-node-name").text(entry => entry.label);
      buttons.append("span").attr("class", "network-node-count");
      return items;
    });
  }

  function layout(addedArtistCode) {
    if (pointerNode?.[0] === "artistCode" && pointerNode[1] === extraCode) pointerNode = null;
    if (focusedNode?.[0] === "artistCode" && focusedNode[1] === extraCode) artistFilter.focus();
    extraCode = addedArtistCode;
    const artists = extraCode === null
      ? featuredArtists
      : [...featuredArtists, totals.artists.get(extraCode)];

    // One SVG unit represents a row in the left-hand list. Adding a selected
    // artist below that list keeps every original endpoint in its position.
    plot.style.setProperty("--network-rows", artists.length);
    plot.style.setProperty("--network-featured-rows", featuredArtists.length);
    svg.attr("viewBox", `0 0 1000 ${artists.length}`);

    joinNodes(artistList, artists, "artistCode");
    joinNodes(techniqueList, techniques, "techniqueCode");

    const artistY = new Map(artists.map(({ code }, index) => [code, index + 0.5]));
    const techniqueY = new Map(techniques.map(({ code }, index) =>
      [code, (index + 0.5) * featuredArtists.length / techniques.length]));
    visibleLinks = Array.from(totals.links.values())
      .filter(link => artistY.has(link.artistCode))
      .sort((a, b) => b.count - a.count);

    for (const group of [contextLinks, cohortLinks]) {
      group.selectAll("path").data(visibleLinks, link => link.key).join("path")
        .attr("class", "network-link")
        .attr("stroke", link => colors.get(link.techniqueCode))
        .attr("d", link => linkPath({
          source: [0, artistY.get(link.artistCode)],
          target: [1000, techniqueY.get(link.techniqueCode)],
        }));
    }

    contextLinks.selectAll("path").selectAll("title").data(link => [link]).join("title");
    highlightLinks();
  }

  function updateNodes(list, eligible, selected, activeCode, isArtist) {
    const eligibleCount = entry => eligible.get(entry.code)?.count ?? 0;
    const count = entry => selected.get(entry.code)?.count ?? 0;
    const buttons = list.selectAll("button")
      .attr("aria-pressed", entry => entry.code === activeCode ? "true" : "false")
      .attr("aria-label", entry => {
        const size = count(entry);
        return `${entry.label}, ${number.format(size)} cohort ${size === 1 ? "record" : "records"}`;
      })
      .attr("title", entry => `${entry.label} · ${number.format(count(entry))} of ${number.format(eligibleCount(entry))} eligible records`)
      .classed("is-empty", entry => count(entry) === 0);
    buttons.select(".network-node-count").text(entry => number.format(count(entry)));
    if (isArtist) {
      buttons.select(".network-marker")
        .style("--context-size", entry => `${Math.max(3, circleDiameter(eligibleCount(entry)))}px`)
        .style("--cohort-size", entry => `${circleDiameter(count(entry))}px`);
    }
  }

  return function render(state, { reference, selected }) {
    currentState = state;
    const { artistCode, techniqueCode } = state;
    const addedArtistCode = artistCode !== null && !featuredCodes.has(artistCode)
      ? artistCode : null;
    if (addedArtistCode !== extraCode) layout(addedArtistCode);

    artistFilter.value = artistCode ?? "";
    techniqueFilter.value = techniqueCode ?? "";
    clear.disabled = artistCode === null && techniqueCode === null;

    const eligible = reference.length === recordCount ? totals : summarizeContributors(reference);
    const cohort = selected.length === reference.length ? eligible : summarizeContributors(selected);
    updateNodes(artistList, eligible.artists, cohort.artists, artistCode, true);
    updateNodes(techniqueList, eligible.techniques, cohort.techniques, techniqueCode, false);

    const eligibleLinkCount = link => eligible.links.get(link.key)?.count ?? 0;
    const selectedLinkCount = link => cohort.links.get(link.key)?.count ?? 0;
    contextLinks.selectAll("path").attr("stroke-width", link =>
      eligibleLinkCount(link) ? linkWidth(eligibleLinkCount(link)) : 0);
    cohortLinks.selectAll("path").attr("stroke-width", link =>
      selectedLinkCount(link) ? linkWidth(selectedLinkCount(link)) : 0);
    contextLinks.selectAll("title").text(link =>
      `${totals.artists.get(link.artistCode).label} · ${totals.techniques.get(link.techniqueCode).label} · ${number.format(selectedLinkCount(link))} of ${number.format(eligibleLinkCount(link))} eligible records`);

    const shownCount = d3.sum(visibleLinks, selectedLinkCount);
    const scope = `Shows the ${number.format(featuredArtists.length)} artists with the most records in the full dataset${extraCode === null ? "" : ", plus the selected artist"}.`;
    const counts = selected.length
      ? `${number.format(selected.length)} cohort ${selected.length === 1 ? "record" : "records"} · ${number.format(shownCount)} represented by links. Technique labels count the full cohort.`
      : "No records match the current selection.";
    coverage.textContent = `${counts} ${scope}`;
  };
}

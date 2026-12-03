const d3 = window.d3;

export function createFeatureMap(container, records, onBrush) {
  const margin = { top: 18, right: 22, bottom: 57, left: 62 };
  const x = d3.scaleLinear()
    .domain([0, d3.max(records, record => record.colorfulness)])
    .nice(6);
  const y = d3.scaleLinear()
    .domain(d3.extent(records, record => record.svdEntropy))
    .nice(6);
  const limits = { color: x.domain(), entropy: y.domain() };
  const theme = getComputedStyle(container);
  const contextColor = theme.getPropertyValue("--feature-context").trim();
  const selectedColor = theme.getPropertyValue("--feature-selected").trim();
  const positions = new Map();
  let bounds = null;
  let reference = records;
  let selected = records;

  const contextCanvas = container.querySelector(".feature-points--context");
  const selectedCanvas = container.querySelector(".feature-points--selected");
  const contextLayer = contextCanvas.getContext("2d");
  const selectedLayer = selectedCanvas.getContext("2d");

  const svg = d3.select(container.querySelector("svg"));
  const xGrid = svg.append("g").attr("class", "grid");
  const yGrid = svg.append("g").attr("class", "grid");
  const xAxis = svg.append("g").attr("class", "axis");
  const yAxis = svg.append("g").attr("class", "axis");
  const xLabel = svg.append("text").attr("class", "axis-label").text("Colorfulness score");
  const yLabel = svg.append("text").attr("class", "axis-label").text("SVD entropy");

  const brush = d3.brush().on("brush end", event => {
    if (!event.sourceEvent) return;
    const selection = event.selection;
    if (!selection) {
      onBrush(null);
      return;
    }
    const [[left, top], [right, bottom]] = selection;
    onBrush({
      colorMin: x.invert(left),
      colorMax: x.invert(right),
      entropyMin: y.invert(bottom),
      entropyMax: y.invert(top),
    });
  });
  const brushLayer = svg.append("g").attr("class", "feature-brush");

  function drawPoints(layer, points, color, opacity, radius) {
    layer.fillStyle = color;
    layer.globalAlpha = opacity;
    for (const record of points) {
      const [px, py] = positions.get(record.id);
      layer.beginPath();
      layer.arc(px, py, radius, 0, 2 * Math.PI);
      layer.fill();
    }
    layer.globalAlpha = 1;
  }

  function drawContext() {
    contextLayer.clearRect(0, 0, container.clientWidth, container.clientHeight);
    drawPoints(contextLayer, reference, contextColor, 0.3, 2);
  }

  function moveBrush() {
    const target = bounds && [
      [x(bounds.colorMin), y(bounds.entropyMax)],
      [x(bounds.colorMax), y(bounds.entropyMin)],
    ];
    const current = d3.brushSelection(brushLayer.node());
    if (current === target || (current && target && current.every((point, i) =>
      point.every((value, j) => Math.abs(value - target[i][j]) < 0.001)))) return;
    brushLayer.call(brush.move, target);
  }

  function highlight() {
    const isFiltered = bounds !== null || selected.length !== records.length;
    container.classList.toggle("is-filtered", isFiltered);
    selectedLayer.clearRect(0, 0, container.clientWidth, container.clientHeight);
    if (isFiltered) drawPoints(selectedLayer, selected, selectedColor, 0.88, 2.6);
  }

  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    const right = width - margin.right;
    const bottom = height - margin.bottom;
    if (right <= margin.left || bottom <= margin.top) return;

    x.range([margin.left, right]);
    y.range([bottom, margin.top]);
    svg.attr("viewBox", `0 0 ${width} ${height}`);
    const xTicks = Math.max(3, Math.floor((right - margin.left) / 90));
    const yTicks = Math.max(4, Math.floor((bottom - margin.top) / 48));

    xGrid.attr("transform", `translate(0,${bottom})`)
      .call(d3.axisBottom(x).ticks(xTicks).tickSize(margin.top - bottom).tickFormat(() => ""));
    yGrid.attr("transform", `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(yTicks).tickSize(margin.left - right).tickFormat(() => ""));
    xAxis.attr("transform", `translate(0,${bottom})`)
      .call(d3.axisBottom(x).ticks(xTicks).tickSizeOuter(0).tickPadding(7));
    yAxis.attr("transform", `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(yTicks).tickSizeOuter(0).tickPadding(7));
    xLabel.attr("x", (margin.left + right) / 2).attr("y", height - 12);
    yLabel.attr("transform", `translate(17,${(margin.top + bottom) / 2}) rotate(-90)`);

    const ratio = window.devicePixelRatio || 1;
    for (const layer of [contextLayer, selectedLayer]) {
      layer.canvas.width = Math.round(width * ratio);
      layer.canvas.height = Math.round(height * ratio);
      layer.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    for (const record of records) {
      positions.set(record.id, [x(record.colorfulness), y(record.svdEntropy)]);
    }

    drawContext();
    brush.extent([[margin.left, margin.top], [right, bottom]]);
    brushLayer.call(brush).call(brush.move, null);
    moveBrush();
    highlight();
  }

  resize();
  new ResizeObserver(resize).observe(container);

  return {
    limits,
    render(nextBounds, { reference: nextReference, selected: nextSelected }) {
      const contextChanged = reference.length !== nextReference.length
        || reference.some((record, index) => record !== nextReference[index]);
      bounds = nextBounds;
      reference = nextReference;
      selected = nextSelected;
      if (!positions.size) return;
      if (contextChanged) drawContext();
      moveBrush();
      highlight();
    },
  };
}

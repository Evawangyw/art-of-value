export function deriveCohorts(records, state) {
  const { artistCode, techniqueCode, period, featureBounds, includeRepeats } = state;
  const reference = [];
  const selected = [];
  const periodReference = [];
  const periodSelected = [];
  const composition = [];

  for (const record of records) {
    if ((!includeRepeats && record.duplicateOf != null)
      || (artistCode !== null && record.artistCode !== artistCode)) continue;

    const matchesFeatures = !featureBounds
      || (record.colorfulness >= featureBounds.colorMin
        && record.colorfulness <= featureBounds.colorMax
        && record.svdEntropy >= featureBounds.entropyMin
        && record.svdEntropy <= featureBounds.entropyMax);

    if (matchesFeatures) composition.push(record);
    if (techniqueCode !== null && record.techniqueCode !== techniqueCode) continue;

    // A period selection highlights a period in the trend without removing other periods.
    periodReference.push(record);
    if (matchesFeatures) periodSelected.push(record);
    if (period !== null && (record.creationDecade ?? "unknown") !== period) continue;

    reference.push(record);
    if (matchesFeatures) selected.push(record);
  }

  return { reference, selected, periodReference, periodSelected, composition };
}

export function summarizeContributors(records) {
  const artists = new Map();
  const techniques = new Map();
  const links = new Map();

  for (const { artistCode, artist, techniqueCode, technique } of records) {
    const artistEntry = artists.get(artistCode) ?? { code: artistCode, label: artist, count: 0 };
    artistEntry.count += 1;
    artists.set(artistCode, artistEntry);

    const techniqueEntry = techniques.get(techniqueCode) ?? { code: techniqueCode, label: technique, count: 0 };
    techniqueEntry.count += 1;
    techniques.set(techniqueCode, techniqueEntry);

    const key = `${artistCode}/${techniqueCode}`;
    const link = links.get(key) ?? { key, artistCode, techniqueCode, count: 0 };
    link.count += 1;
    links.set(key, link);
  }

  return { artists, techniques, links };
}

function quantileSorted(values, probability) {
  if (!values.length) return null;
  const index = (values.length - 1) * probability;
  const lowerIndex = Math.floor(index);
  const lower = values[lowerIndex];
  const upper = values[Math.ceil(index)];
  return lower + (index - lowerIndex) * (upper - lower);
}

export function summarizeCohort(records) {
  const artists = new Set();
  const techniques = new Map();
  const prices = [];

  for (const record of records) {
    artists.add(record.artistCode);
    const entry = techniques.get(record.techniqueCode) ?? {
      label: record.technique,
      code: record.techniqueCode,
      count: 0,
    };
    entry.count += 1;
    techniques.set(record.techniqueCode, entry);
    if (Number.isFinite(record.priceEur)) prices.push(record.priceEur);
  }

  prices.sort((a, b) => a - b);
  return {
    count: records.length,
    artistCount: artists.size,
    techniqueCount: techniques.size,
    techniques: Array.from(techniques.values()).sort((a, b) =>
      b.count - a.count || a.label.localeCompare(b.label)),
    median: quantileSorted(prices, 0.5),
    p10: quantileSorted(prices, 0.1),
    p90: quantileSorted(prices, 0.9),
  };
}

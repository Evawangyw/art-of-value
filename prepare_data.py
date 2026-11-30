"""Prepare The Art of Value's dashboard records.

From the project directory: python3 prepare_data.py (requires openpyxl and Unidecode).
Writes data/records.json and data/records.sample.json. Each id identifies a data
row in the published CSV, including repeats. sourceRow counts the header as row 1.
Compare duplicateOf with null to retain just the first copy of each exact row.

The workbook has no shared lot ID with the CSV. Corroborate labels and dates
using price, physical area, technique and year evidence. Never join by position.
creationYear is nullable. creationDecade is the numeric start of a decade, or
null for "Unknown creation period". yearScaled preserves the published value.

Method references: Patryk Mauer, RepOD doi:10.18150/AEQF8C and
https://github.com/PatrykMauer/art-data-prep-pipeline/tree/f2a054b
(process_data.py, columns_structure.py, feature_scaling.py).
"""

import argparse
import csv
import json
import math
import random
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import BadZipFile

from artist_matching import ArtistCatalogue

ROOT = Path(__file__).resolve().parent
COLUMNS = ("ARTIST", "TECHNIQUE", "SIGNATURE", "CONDITION", "TOTAL DIMENSIONS",
           "YEAR", "Colorfulness Score", "SVD Entropy", "PRICE")

# Distinct scaled ordinals in this release. The workbook check below corroborates
# each label independently. Keep the published code as the category key.
TECHNIQUES = {
    -1.881906246: "Collotype", -1.295299686: "Etching", -0.708693126: "Linocut",
    -0.122086567: "Lithograph", 0.464519993: "Mixed media", 1.051126553: "Offset print",
    1.637733112: "Photogravure", 2.224339672: "Photolithography",
    2.810946232: "Pochoir", 3.397552791: "Woodcut print",
}


def workbook_technique(value):
    """Use unambiguous catalogue terms, including the author's etching aliases."""
    value = str(value or "").strip().casefold()
    for label in TECHNIQUES.values():
        if value == label.casefold():
            return label
    return {"aquatint": "Etching", "drypoint": "Etching", "offset": "Offset print",
            "woodcut": "Woodcut print", "heliogravure": "Photolithography",
            "heliography": "Photolithography"}.get(value)


def area_cm2(value):
    """Use explicit metric dimensions only. The author uses the two longest sides."""
    match = re.fullmatch(r"([\d.,\s×x]+?)\s*(cm|mm|m)", str(value or "").strip(), re.I)
    if not match:
        return None
    try:
        sides = sorted(float(s.strip().replace(",", ".")) for s in re.split("[x×]", match[1]))
    except ValueError:
        return None
    if len(sides) < 2:
        return None
    factor = {"cm": 1, "mm": 0.1, "m": 100}[match[2].lower()]
    return round(sides[-1] * sides[-2] * factor**2, 3)


def decoded_area(scaled):
    # Unique-price anchors: €256 -> 31 × 24 cm, €273 -> 65 × 50 cm.
    return round(744 + (scaled + 0.905032103) * (3250 - 744) / (0.591976026 + 0.905032103), 3)


def decoded_year(scaled):
    # The same anchors carry explicit years 1967 and 1989. Verify the integer grid.
    year = 1967 + (scaled + 0.304312169) * 22 / (0.706936792 + 0.304312169)
    if abs(year - round(year)) > 0.00001:
        raise ValueError(f"YEAR {scaled} falls outside the release's calibrated grid")
    return round(year)


@dataclass(frozen=True)
class CatalogueEntry:
    artist: str
    technique: str | None
    earliest: int | None
    latest: int | None
    exact: bool


def catalogue_entry(row):
    # Preserve attribution qualifiers such as "(after)" in names.
    artist = re.sub(r"\(\s*\d{4}\s*[-–—]\s*\d{0,4}\s*\)", "", str(row["ARTIST"] or ""))
    artist = " ".join(artist.split())
    year = str(row["YEAR"] or "").strip()
    period = year or str(row["PERIOD"] or "").strip()
    exact = bool(re.fullmatch(r"\d{4}", year))
    bounds = re.fullmatch(r"(\d{4})\s*[-–—]\s*(\d{4})", period)
    earliest = latest = None
    if exact:
        earliest = latest = int(year)
    elif bounds and bounds[1] <= bounds[2]:
        earliest, latest = map(int, bounds.groups())
    return CatalogueEntry(artist, workbook_technique(row["TECHNIQUE"]), earliest, latest, exact)


def read_workbook(path):
    from openpyxl import load_workbook

    workbook = load_workbook(path, read_only=True, data_only=True)
    index = defaultdict(set)
    artist_catalogue = ArtistCatalogue()
    try:
        rows = iter(workbook["Sheet1"].values)
        header = next(rows)
        fields = ("PRICE", "TOTAL DIMENSIONS", "YEAR", "PERIOD", "TECHNIQUE", "ARTIST",
                  "OBJECT", "AUCTION DATE", "DESCRIPTION", "SIGNATURE", "CONDITION")
        positions = [header.index(field) for field in fields]
        for values in rows:
            row = dict(zip(fields, (values[i] for i in positions)))
            try:
                price = float(str(row["PRICE"]).replace(",", ""))
            except ValueError:
                artist_catalogue.add(row, None)
                continue
            area = area_cm2(row["TOTAL DIMENSIONS"])
            if area is not None:
                index[price, area].add(catalogue_entry(row))
            artist_catalogue.add(row, price)
    finally:
        workbook.close()
    return index, artist_catalogue


def read_records(path):
    records, first_ids = [], {}
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if set(reader.fieldnames or []) != set(COLUMNS) or len(reader.fieldnames) != len(COLUMNS):
            raise ValueError(f"{path}: expected the nine published auction CSV columns")
        for number, row in enumerate(reader, 2):
            try:
                values = tuple(float(row[c]) for c in COLUMNS)
                artist, technique, signature, condition, area, year, color, entropy, price = values
                if None in row or not all(map(math.isfinite, values)) or not artist.is_integer():
                    raise ValueError("expected a finite numeric row with an integer artist code")
                if technique not in TECHNIQUES or price <= 0:
                    raise ValueError("unexpected technique code or nonpositive EUR price")
                if signature not in range(3) or condition not in range(3):
                    raise ValueError("unexpected signature or condition code")
                year_value = decoded_year(year)
            except (TypeError, ValueError) as error:
                raise ValueError(f"{path}, row {number}: {error}") from error
            record_id = f"print-{number - 1:05d}"
            records.append(dict(id=record_id, sourceRow=number, artistCode=int(artist),
                                techniqueCode=technique, technique=TECHNIQUES[technique],
                                colorfulness=color, svdEntropy=entropy, priceEur=price,
                                yearScaled=year, duplicateOf=first_ids.get(values),
                                _key=(price, decoded_area(area)), _year=year_value,
                                _signature=int(signature), _condition=int(condition)))
            first_ids.setdefault(values, record_id)
    if not records:
        raise ValueError(f"{path}: no records")
    return records


def artist_key(name):
    folded = unicodedata.normalize("NFKD", name.casefold())
    return "".join(c for c in folded if not unicodedata.combining(c))


def compatible(entry, year):
    return entry.earliest is None or entry.earliest <= year <= entry.latest


def enrich(records, catalogue):
    # Count distinct price/area/year combinations so repeated copies cannot
    # establish a mapping. Only use exact workbook years to establish labels.
    evidence = defaultdict(lambda: defaultdict(set))
    technique_evidence = defaultdict(set)
    for row in records:
        year, key = row["_year"], row["_key"]
        entries = catalogue.get(key, ())
        dated = [e for e in entries if e.exact and e.earliest == year]
        labels = {e.technique for e in dated}
        if labels == {row["technique"]}:
            technique_evidence[row["technique"]].add((key, year))
        candidates = [e for e in entries if e.technique == row["technique"] and compatible(e, year)]
        names = {artist_key(e.artist) for e in candidates}
        if len(names) == 1 and any(e.exact for e in candidates) and "" not in names:
            evidence[row["artistCode"]][names.pop()].add((key, year))

    for label in {r["technique"] for r in records}:
        if len(technique_evidence[label]) < 2:
            raise ValueError(f"Workbook does not corroborate the release calibration for {label}")

    # Common artists can have occasional conflicting workbook matches. Require a
    # 95% consensus across at least ten distinct anchors in that case. Sparse
    # codes need two unanimous anchors. Retain the code as the grouping key.
    artist_keys = {}
    for code, names in evidence.items():
        name, anchors = max(names.items(), key=lambda item: len(item[1]))
        total = sum(len(group) for group in names.values())
        if (len(names) == 1 and total >= 2) or (total >= 10 and len(anchors) / total >= .95):
            artist_keys[code] = name
    display = {}
    for entries in catalogue.values():
        for entry in entries:
            key = artist_key(entry.artist)
            # Pick a deterministic spelling and prefer the accented version.
            display[key] = max(display.get(key, ""), entry.artist, key=lambda n: (not n.isascii(), n))

    for row in records:
        year, key = row.pop("_year"), row.pop("_key")
        artist = artist_keys.get(row["artistCode"])
        row["artist"] = display.get(artist, f"Artist {row['artistCode']}")
        row["creationYear"] = row["creationDecade"] = None
        row["dateBasis"] = "unknown"
        # Without an artist mapping, require agreement across every compatible
        # artist at this price, area and technique before assigning a period.
        matches = [e for e in catalogue.get(key, ()) if e.technique == row["technique"]
                   and compatible(e, year) and (artist is None or artist_key(e.artist) == artist)]
        if not matches:
            continue
        if all(e.exact for e in matches):
            row.update(creationYear=year, creationDecade=year // 10 * 10, dateBasis="workbook-year")
        elif all(e.earliest is not None and e.earliest // 10 == e.latest // 10 for e in matches):
            row.update(creationDecade=year // 10 * 10, dateBasis="workbook-decade")


def summarize(rows):
    if not rows:
        return "0 records"
    prices = sorted(r["priceEur"] for r in rows)
    # Linear interpolation, equivalent to d3.quantileSorted.
    def quantile(p):
        i = (len(prices) - 1) * p
        return prices[math.floor(i)] + (i % 1) * (prices[math.ceil(i)] - prices[math.floor(i)])
    return (f"{len(rows):,} records, {len({r['artistCode'] for r in rows})} artists, "
            f"median €{quantile(.5):g}, P10–P90 €{quantile(.1):g}–€{quantile(.9):g}")


def write_json(path, records):
    with NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as output:
        temporary = Path(output.name)
        try:
            output.write("[\n")
            for i, record in enumerate(records):
                if i:
                    output.write(",\n")
                json.dump(record, output, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            output.write("\n]\n")
            output.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--csv", type=Path, default=ROOT / "dataset/auction_results_color_svd.csv")
    parser.add_argument("--workbook", type=Path, default=ROOT / "dataset/results_2024_05_11.xlsx")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "data")
    args = parser.parse_args()
    records = read_records(args.csv)
    catalogue, artist_catalogue = read_workbook(args.workbook)
    display_names = artist_catalogue.match(records)
    enrich(records, catalogue)
    for row in records:
        row.pop("_signature")
        row.pop("_condition")
        code = row["artistCode"]
        if row["artist"] == f"Artist {code}" and code in display_names:
            row["artist"] = display_names[code]
    brush = [r for r in records if 100 <= r["colorfulness"] <= 125 and 6 <= r["svdEntropy"] <= 6.5]
    for label, rows in [("All", records), ("Proposal brush", brush)]:
        print(f"{label}: {summarize(rows)}")
        print(f"{label}, exact repeats excluded: {summarize([r for r in rows if r['duplicateOf'] is None])}")
    print("Date coverage:", dict(Counter(r["dateBasis"] for r in records)))
    print("Named artist codes:", len({r["artistCode"] for r in records if r["artist"] != f"Artist {r['artistCode']}"}))
    # Give the UI handoff at least one example of every technique.
    representatives = {}
    for row in records:
        representatives.setdefault(row["technique"], row)
    selected_ids = {row["id"] for row in representatives.values()}
    remainder = [row for row in records if row["id"] not in selected_ids]
    extra = random.Random(42).sample(remainder, min(100, len(records)) - len(selected_ids))
    sample = sorted([*representatives.values(), *extra], key=lambda r: r["sourceRow"])
    args.output_dir.mkdir(parents=True, exist_ok=True)
    write_json(args.output_dir / "records.json", records)
    write_json(args.output_dir / "records.sample.json", sample)


if __name__ == "__main__":
    try:
        main()
    except ModuleNotFoundError as error:
        if error.name not in {"openpyxl", "unidecode"}:
            raise
        sys.exit("Install the data preparation dependencies with: python3 -m pip install openpyxl Unidecode")
    except BadZipFile:
        sys.exit("Invalid source workbook. If this checkout contains a Git LFS pointer, run git lfs pull.")
    except (OSError, ValueError) as error:
        sys.exit(str(error))

"""Recover artist display names from the workbook using six matching fields.

Source rules: Mauer, Appendix A (doi:10.3390/app142311006) and
https://github.com/PatrykMauer/art-data-prep-pipeline/tree/f2a054b/src/data.
The sorted artist string is an identity key. Display labels preserve spelling
and credit qualifiers such as (after).
"""

import re
from collections import Counter, defaultdict
from functools import lru_cache


NAME_NOISE = re.compile(
    r'\d{4}\s*[-–]\s*\d{4}|\d{4}\s*[-–]|\d{4}|'
    r'\b[MDCLXVI]+\b-\b[MDCLXVI]+\b|\b[MDCLXVI]+\b|'
    r'\b[MDCLXVI]e+\b| - | – |Fl\.|fl\.|fl |[(),.*/?;:]|&amp'
)
AFTER = re.compile(r"d'apres|d'apre|'apres|after|afte|After|nach|naar|dopo")
DISPLAY_DATE = re.compile(r"\s*\(\s*\d{4}(?:\s*[-–—]\s*\d{0,4})?\s*\)")
AFTER_WORDS = r"(?:after|d['’]apr[eè]s|nach|naar|dopo)"
DISPLAY_AFTER = re.compile(rf"\(\s*{AFTER_WORDS}\s*\)|\b{AFTER_WORDS}\b", re.I)

DIMENSIONS = re.compile(
    r"(\d+(?:[,.]\d+)?)\s*[x,×]\s*(\d+(?:[,.]\d+)?)(?:\s*[x,×]\s*(\d+(?:[,.]\d+)?))?\s*(cm|mm|in|ft|yd|mi|m)"
)
UNIT_TO_CM = {"cm": 1, "mm": .1, "in": 2.54, "ft": 30.48, "yd": 91.44, "mi": 160934.4, "m": 100}
PERIOD_YEAR = {
    **{f"{year}-{year + 9}": year + 4 for year in range(1900, 2010, 10)},
    **{f"{year}-{year + 10}": year + 5 for year in range(1900, 2020, 10)},
    "2010-present": 2018, "2020+": 2021, "XXI": 2020, "XX": 1950, "21st": 2020, "20th": 1950,
}

# The first workbook technique match wins. Rejected techniques still take
# precedence when the source lists them ahead of an accepted technique.
TECHNIQUE_GROUPS = (
    (None, "oil on board|oil on canvas|oil on panel|oil on paper|gouache|pastel|watercolour|"
           "acrylic on board|acrylic on canvas|acrylic on panel|acrylic on paper|giclée"),
    ("Etching", "etching|drypoint|aquatint"),
    ("Lithograph", "lithograph"),
    (None, "silkscreen / serigraph"),
    ("Woodcut print", "woodcut print"),
    (None, "albumen paper process|ambrotype|autochrome process|blueprint process|"
           "bromoil (process)|c-print|cabinet card|calotype|carbon print|carte de visite|collodion"),
    ("Collotype", "collotype"),
    (None, "daguerreotype|digital print|dye transfer print|engraving|ferrotype|"
           "gelatin printing-out paper, p.o.p.|gelatin-silver print|gum-bichromate print|intaglio process"),
    ("Mixed media", "mixed media"),
    (None, "monoprint"),
    ("Offset print", "offset"),
    (None, "photogenic drawing"),
    ("Photogravure", "photogravure"),
    ("Photolithography", "photolithography|helio|chromography"),
    (None, "planographic method|platinotype|polaroid|relief process|salted paper print|"
           "single transfer carbroprint|unknown|wire photo|woodburytype|silk|serigraph|screen"),
    ("Woodcut print", "woodcut"),
    (None, "gicl|resin"),
    ("Pochoir", "pochoir"),
    ("Linocut", "lino"),
)
TECHNIQUE_RULES = tuple(
    (term, label) for label, terms in TECHNIQUE_GROUPS for term in terms.split("|")
)

# The ColorSVD CSV uses alphabetical ordinals for these fields. Calibrated
# against unambiguous workbook matches for already identified artists.
SIGNATURE_RULES = (("hand signed", 0), ("not signed", 1), ("plate signed", 2))
CONDITION_RULES = (
    ("excellent condition", 0), ("new", 0), ("fair condition", 1),
    ("age", 1), ("needs restoration", 1), ("good", 2),
)


@lru_cache(maxsize=None)
def normalized_artist(raw_name):
    from unidecode import unidecode

    name = NAME_NOISE.sub("", unidecode(raw_name))
    name = AFTER.sub("after", name).strip()
    if name.startswith("after "):
        # Reproduce the author's source transformation for incoming prefixes.
        name = name.lstrip("after ") + " after"
    if re.search(r"attr|Attr|print|Print", name):
        return ""
    return "".join(sorted(re.sub(r"\W+", "", name.lower())))


def display_artist(raw_name):
    name = DISPLAY_DATE.sub("", raw_name)
    is_after = bool(DISPLAY_AFTER.search(name))
    name = " ".join(DISPLAY_AFTER.sub("", name).split()).strip(" ,")
    return f"{name} (after)" if is_after else name


def classify(value, rules, default=None):
    text = str(value or "").casefold()
    return next((label for term, label in rules if term in text), default)


def workbook_area(value, description):
    raw = str(value or "")
    if not raw:
        match = DIMENSIONS.search(description)
        if not match:
            return None
        raw = "×".join(part for part in match.groups()[:3] if part) + " " + match[4]

    ratio = None
    for unit, factor in UNIT_TO_CM.items():
        if unit in raw:
            raw = raw.replace(unit, "")
            ratio = factor
            break

    sides = []
    for part in raw.split("×" if "×" in raw else "x"):
        try:
            sides.append(float(part.replace(",", ".")))
        except ValueError:
            continue
    if len(sides) < 2:
        return None
    large, small = sorted(sides, reverse=True)[:2]
    if ratio is None:
        ratio = 1 if large < 150 else .1
    return round((large * ratio) * (small * ratio), 3)


def supported_match(candidates):
    if not candidates:
        return None
    name = max(candidates, key=lambda key: len(candidates[key]))
    support = len(candidates[name])
    total = sum(map(len, candidates.values()))
    if (len(candidates) == 1 and support >= 2) or (total >= 10 and support / total >= .95):
        return name
    return None


class ArtistCatalogue:
    def __init__(self):
        self.index = defaultdict(set)
        self.display_names = defaultdict(Counter)
        self.raw_name_counts = Counter()

    def add(self, row, price):
        name = str(row["ARTIST"] or "").strip()
        key = normalized_artist(name) if name else ""
        if not key:
            return
        self.raw_name_counts[key] += 1
        object_type = str(row["OBJECT"] or "Print")
        if "Print" not in object_type or not row["AUCTION DATE"] or price is None or not 0 < price <= 10000:
            return
        description = str(row["DESCRIPTION"] or "")
        if re.search(r"poster|plakat", description, re.I):
            return
        technique = classify(row["TECHNIQUE"], TECHNIQUE_RULES)
        if technique is None:
            return
        year_text = str(row["YEAR"] or "")
        year_token = re.search(r"\d{4}", year_text)
        year = int(year_token[0]) if year_token else None
        if not year_text:
            year = PERIOD_YEAR.get(str(row["PERIOD"] or "").split(",")[0])
        if year is None or year < 1900:
            return
        area = workbook_area(row["TOTAL DIMENSIONS"], description)
        if area is None or not 10 <= area <= 10000:
            return
        signature = classify(row["SIGNATURE"], SIGNATURE_RULES, 1)
        condition = classify(row["CONDITION"], CONDITION_RULES, 2)
        self.index[(price, area, year, technique, signature, condition)].add(key)
        self.display_names[key][display_artist(name)] += 1

    def match(self, records):
        evidence = defaultdict(lambda: defaultdict(set))
        for row in records:
            anchor = (*row["_key"], row["_year"], row["technique"])
            names = self.index.get((*anchor, row["_signature"], row["_condition"]), ())
            if len(names) == 1:
                name = next(iter(names))
                evidence[row["artistCode"]][name].add(anchor)

        matches = {code: name for code, candidates in evidence.items()
                   if (name := supported_match(candidates))}
        uses = Counter(matches.values())
        matches = {code: name for code, name in matches.items() if uses[name] == 1}

        # A normalized name already verified for one code cannot explain a
        # conflicting row under another code. Use Appendix A.2's frequency
        # requirement to resolve conflicts that remain after that check.
        reserved = set(matches.values())
        resolved = {}
        for code, candidates in evidence.items():
            if code in matches:
                continue
            remaining = {name: anchors for name, anchors in candidates.items() if name not in reserved}
            if len(remaining) > 1:
                remaining = {name: anchors for name, anchors in remaining.items()
                             if self.raw_name_counts[name] >= 10}
            name = supported_match(remaining)
            if name:
                resolved[code] = name
        uses = Counter(resolved.values())
        matches.update({code: name for code, name in resolved.items() if uses[name] == 1})

        return {code: self.display_names[name].most_common(1)[0][0] for code, name in matches.items()}

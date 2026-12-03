# The Art of Value

Information Visualization final project exploring print-auction records through colorfulness, SVD entropy, artists, printmaking techniques, creation periods, and recorded sale prices.

## Run locally

From the project directory, start a static server and open [http://localhost:8000](http://localhost:8000).

```sh
python3 -m http.server 8000 --bind localhost
```

View 1 reads the full `data/records.json` dataset. Drag a rectangle on the chart or use **Enter exact bounds**. **Try example region** applies the proposal's colorfulness range of 100–125 and SVD entropy range of 6–6.5. With exact repeats included, it selects 485 records across 129 artists and 7 techniques, with a €95 median and a 10th–90th percentile range of €27.20–€400. Exact repeats are included by default and can be toggled.

View 2 shows a network of the 20 most represented artists in the full dataset and all 10 techniques. The feature map and network highlight the same cohort and show pale marks for records eligible before brushing. View 2 reports the cohort size and how many records its visible links represent. Select a node or use the filters above the network to narrow the dashboard while keeping the brush. The artist menu includes all 395 artist codes. Selecting an artist outside the top 20 adds a row below the featured artists. **Clear contributor filters** keeps the feature region and repeat-row setting. **Clear region** keeps contributor filters active.

View 3 shows the feature cohort as a treemap grouped by creation decade and technique. Select a tile to filter by both categories. Other tiles stay in view for context, and the decade menu also includes records with unknown dates.

View 4 compares price distributions across all ten techniques on a shared logarithmic EUR axis. The outlined reference uses the current artist, technique, decade, and repeat-row filters. The filled selected profile also applies the feature region. The expandable table lists exact statistics and counts.

View 5 compares medians across verified creation decades while retaining every decade under the current artist and technique filters. Click a decade to filter the dashboard or use the inspection menu to review counts and artist concentration. A series has a gap wherever that decade has fewer than five priced records.

## Dataset

- `dataset/auction_results_color_svd.csv`: processed auction records with colorfulness and SVD entropy features.
- `dataset/results_2024_05_11.xlsx`: source workbook, stored with Git LFS.

Source: Patryk Mauer, [Art auction result of prints (RepOD)](https://repod.icm.edu.pl/dataset.xhtml?persistentId=doi:10.18150/AEQF8C).

Regenerate the dashboard records with `python3 prepare_data.py` after installing `openpyxl` and `Unidecode`. Artist names are recovered by applying the paper's Appendix A name normalization to the workbook and checking for repeated matches on price, area, year, technique, signature, and condition. The dashboard uses readable names and retains attribution qualifiers such as “after.” The published artist codes are the keys used for grouping and filtering.

## Clone

Install [Git LFS](https://git-lfs.com/) before cloning to download the full workbook:

```sh
git lfs install
git clone https://github.com/Evawangyw/art-of-value.git
cd art-of-value
git lfs pull
```

## Sync changes

```sh
git add .
git commit -m "Update project data or visualization"
git push
```

The `guideline/` folder and macOS metadata are excluded from version control. Git LFS manages Excel files in `dataset/`; the CSV is tracked directly by Git.

# The Art of Value

Information Visualization final project exploring print-auction records through colorfulness, SVD entropy, artists, printmaking techniques, creation periods, and recorded sale prices.

## Run locally

From the project directory, start a static server and open [http://localhost:8000](http://localhost:8000).

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

View 1 reads the full `data/records.json` dataset. Drag a rectangle on the chart or use **Enter exact bounds**. **Try example region** applies the proposal's colorfulness range of 100–125 and SVD entropy range of 6–6.5. With exact repeats included, it selects 485 records across 129 artists and 7 techniques, with a €95 median and a 10th–90th percentile range of €27.20–€400. Exact repeats are included by default and can be toggled.

View 2 shows a network of the 20 most represented artists in the full dataset and all 10 techniques. Both views highlight the same cohort and show pale marks for records eligible before brushing. View 2 reports the cohort size and how many records its visible links represent. Select a node or use the filters above the network to narrow both views while keeping the brush. The artist menu includes all 395 artist codes. Selecting an artist outside the top 20 adds a row below the featured artists. **Clear contributor filters** keeps the feature region and repeat-row setting. **Clear region** keeps contributor filters active.

### Connect the remaining views

- `main.js` derives one cohort snapshot after each `state.js` update. Mount the other views there and render from the same state and cohort snapshot.
- `featureBounds` stores inclusive colorfulness and SVD entropy limits. Update categories using `store.set({ artistCode, techniqueCode, period })` with the keys being changed. A period is a numeric creation decade, `"unknown"`, or `null` for every period. Clear region updates only `featureBounds`. Reset all restores the initial dashboard state.
- `summaries.js` supplies `selected` with the feature brush and category filters, and `reference` with the same category filters. `periodSelected` and `periodReference` retain all periods for the creation-period chart.
- D3 v7.9.0 is vendored with its license, and dashboard styling lives in `style.css`.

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

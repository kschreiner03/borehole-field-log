# Borehole Field Log — Complete User Guide and SOP

For version 0.4.2 · updated Nov 30, 2026

## 0. How to use this guide

This guide takes a new user from installing Borehole Field Log to logging, checking, issuing and mapping boreholes with confidence. It covers version 0.4.2 on Windows; the Mac version works the same way.

- **New to the app:** read sections 1 to 4 in order with the example project open (section 1.4), and do each step as you read it.
- **Field staff:** sections 3 (logging), 12 (field codes) and 13.1 (field day SOP) are the core.
- **Reviewers and project leads:** sections 4 (the log and the checker), 5 to 7 (data, lab, maps) and 13.2 to 13.4 (QA, issuing, multi-person projects).
- **Looking something up:** use the quick reference (section 12), or press **Ctrl+K** in the app to search for any command.

### Quick start in ten steps

1. Install the app from the download page and open it (section 1.1).
2. Set your company name, logo and initials: **Tools › Company, logo and initials…** (section 11).
3. Create a project: **File › New project…**, then fill in the project number, client and location.
4. Add a borehole: **File › New borehole** (**Ctrl+N**), then fill in **Details & photos**: name, date, method, coordinates and ground elevation.
5. Log the soil on **Soil & observations**: type a layer such as `0-0.3 TOP` and press Enter, or use the step-by-step buttons (section 3.3).
6. Add samples and SPT blows on **Samples & lab** (section 3.6).
7. Record groundwater and any standpipe on **Water & well** (section 3.9).
8. Run **Boreholes › Check log** and fix what it lists (section 4.3).
9. Save the project: **File › Save project** (**Ctrl+S**) to a `.bhp` file.
10. Print the log: **Reports › This log (PDF)** (**Ctrl+P**) (section 4.4).

## 1. Getting started

Install once, let the app update itself, and learn the five areas of the window: the rail, the toolbar, the page, the side panel and the status bar.

### 1.1 Install

1. Open the download page ([kschreiner03.github.io/borehole-field-log](https://kschreiner03.github.io/borehole-field-log/)) and download **Borehole-Field-Log-Setup-x.y.z.exe** (Windows) or the `.dmg` (Mac).
2. Run it. The Windows installer is not code-signed, so Windows may say the publisher is unknown: choose **More info › Run anyway**.
3. Open **Borehole Field Log** from the Start menu.

Everything you enter is saved on your computer as you type. Project files (`.bhp`) are for sharing, backing up and moving work between computers (section 2).

### 1.2 Updates

- The app checks for a new version when it starts and tells you when one is ready. You can also use **Help › Check for updates…**.
- Updating keeps all your projects. Save a project file before a large update anyway (section 13.2).

### 1.3 A tour of the window

| Area | Where | What it is for |
| --- | --- | --- |
| Menu bar | Top of the window | File, Edit, View, Project, Boreholes, Tools, Reports, Help |
| Toolbar | Under the menu bar | Projects, New borehole, Save, Undo / Redo, **Log borehole**, PDF, **Find anything (Ctrl+K)**, Tutorial, Settings |
| Rail | Left edge | The pages: Overview, Plan, Borehole, Map, Tables, Water, Lab, Soil, Section, Model, 3D, Outputs, Add-ons |
| Page | Centre | The page you picked on the rail |
| Side panel | Left or right of the page | Contents of the map, the Toolbox, and page settings |
| Status bar | Bottom | Save state, map scale, coordinates and the coordinate system |

The **borehole page** has four data tabs: **Details & photos**, **Soil & observations**, **Samples & lab** and **Water & well**, with the live log beside them. **View › Full log** (**Ctrl+2**) shows the log full size and **View › PDF preview** (**Ctrl+3**) shows the printed page.

**Find anything (Ctrl+K)** searches commands, pages, boreholes and settings. When you can't find something, start there.

### 1.4 Practise on an example project

**Tools › Load example: oil lease delineation** loads a complete fictional site with ten boreholes, wells, lab results and a map. Try every step in this guide on it. When you are done, use **Project › Remove example boreholes**.

Other examples: a service-station plume, the Dawn Lake excavation, and a cross-section and plume. Two guided tutorials are under **Help** (cross-section and groundwater model).

## 2. Projects and files

A project holds its boreholes, map, plan, lab results and report pages; it lives on your computer and is shared as one `.bhp` file.

### 2.1 Projects

- **File › Projects…** opens the projects home: open, create, rename or remove a project.
- **File › New project…** starts one. **File › Project details…** holds the project number, client and location, which print on every log, and the project's **Soil classification** (section 3.4).
- **Project › Copy details to all boreholes…** pushes the project's details (number, client, location) onto every borehole in it.

### 2.2 File types

| File | What it holds | Use it to |
| --- | --- | --- |
| `.bhp` project | One project: boreholes, photos, site drawing, map layers, plan, report pages | Save, share, archive, move to another computer |
| `.bh` borehole | One borehole and its photos | Send a single borehole to someone |
| `.bhlog` backup | Every project, company settings and photos | Back up the whole computer's work |
| `.xlsx` | Data or a formatted log workbook | Hand results to others, or import field data |

### 2.3 Saving and opening

- **File › Save project** (**Ctrl+S**) writes the open project to its `.bhp` file. The first time it asks where; after that it saves in place.
- **File › Save project as…** (**Ctrl+Shift+S**) saves a copy under a new name or folder.
- **File › Open…** (**Ctrl+O**) opens a `.bhp`, `.bh` or `.bhlog`. Opening a `.bhp` **replaces your copy of that project** with the file's. If your copy has newer work, the app lists it and asks before replacing.
- **File › Back up everything (.bhlog)…** saves every project at once. Do this weekly (section 13.2).

### 2.4 Working together: bringing boreholes from a colleague

Several people can log the same project separately and bring their boreholes together. It works by passing files: two people editing the same borehole are not merged, and the copy you choose wins.

1. Each person saves their project (**Ctrl+S**) and sends the `.bhp` file, or exports single boreholes with **Boreholes › Export this borehole (.bh)…**.
2. The person collecting opens their own project, then **File › Add boreholes from another file (.bhp, .bhlog, .bh)…** and picks the colleague's file.
3. The list shows every borehole in the file, with its layers, samples and last edit, and how it compares with yours:
   - **New here:** not in your project; ticked.
   - **Newer than yours:** edited after your copy; ticked, and replaces yours.
   - **Older than yours:** not ticked; tick it only to go back to that copy.
   - **The same as yours:** not ticked.
4. Click **Add ticked boreholes**. They join the project you have open, with their photos, and a message says how many were added and replaced.

A borehole matches by its internal ID, then by name. Agree names before drilling (BH25-01, BH25-02 …) so two people never use the same name for different holes.

## 3. Logging a borehole

A borehole is logged on four tabs, top to bottom: details, soil, samples, then water. The log beside them redraws as you type.

### 3.1 Create the borehole

**File › New borehole** (**Ctrl+N**) adds one to the open project. **Boreholes › Duplicate** copies the open one (handy for a row of similar holes), and **Boreholes › Save as template** keeps a setup to start from.

### 3.2 Details & photos

Fill in, at least: borehole name, date started (and finished), logged by, drilling contractor and rig, method (for example solid-stem auger, 150 mm), hammer type and its energy ratio (for SPT corrections), coordinates (easting and northing, or latitude and longitude), the coordinate system, ground elevation and its datum, and the termination reason (for example target depth reached, auger refusal). Latitude and longitude are in decimal degrees (a positive longitude is read as west, and you can paste “53.28, -110.01” into Latitude); typing them fills the UTM easting and northing, and typing an easting and northing updates them.

- **CSSC great group (soil profile) and subgroup:** for soil-science logs, for example Orthic + Gray Luvisol. This names the soil profile; it does not set how layers are classified (that is the project's **Soil classification**, section 3.4).
- **Photos:** add core, site and sample photos here. They are kept in the project file.

### 3.3 Soil layers: three ways to log

**1. Type the layer** (fastest once learned). In **Type the layer**, write depths and the description, then press Enter:

```
1.2-3.5 SP fine to medium grained, trace silt, compact, moist, brown
0-0.3 TOP
2.0-2.6 SiCL, St, moist, dark grey
```

- The line under the box repeats your text with each part underlined in the colour of what it became (soil, modifiers, consistency, moisture, colour, other features, origin); hover a part to see which. **Reads as …** below it sums it up, before you press Enter.
- A word neither the app nor the project has used before is shaded amber, so a typo such as `brwn` or `stif` stands out. Words it does not know still go to **Other features**, so nothing is lost.
- As you type, suggestions appear under the box: soils in the project's classification at the start of the line, then the project's own words. **Tab** takes the first one.
- **Alt+↑** and **Alt+↓** move to the layer above or below, applying what you typed. Enter on the last layer starts the next one, with its top depth already typed.
- The layer you are editing is shaded on the live log beside the editor, with a bar beside its description.
- At the bottom, **Add a layer by typing** adds the next layer the same way.
- On the log you can also click a layer's description and type over it; Enter applies, Esc cancels.

**2. Step by step** (best on a tablet). The layer editor walks through: Soil › Modifiers › Plasticity or gradation › Consistency / compactness › Moisture › Colour › Other features › Origin. Each step has buttons; **More…** shows the full list and **+ other…** lets you type. **Boreholes › Log step by step** (**Ctrl+L**) runs the whole borehole this way.

**3. The layers table.** **Tables › Soil layers** shows every layer as a spreadsheet; type or paste into it (section 5.1).

Use the **⋯** menu on a layer to insert a layer above, duplicate, split in two, move, or delete. **Same as layer above** copies the description down. **Same as another borehole…** lists the layers of the project's other boreholes, nearest first; pick one to copy its description into this layer, which keeps its own depths. Tick **Part of the unit above** to log a change within a unit (a dashed boundary and a short note such as "– grey, wet").

### 3.4 Soil names: USCS, CSSC and the rest

The **Soil** list holds every naming system. Pick from it, or type the symbol or code.

| System | Examples | When to use |
| --- | --- | --- |
| USCS / CFEM group symbols | CL, CI, CH, ML, SM, SP, GW, TOP, FILL, PT, bedrock | Geotechnical and environmental logs (CFEM, Modified USCS) |
| CSSC texture classes (22) | Si, SiL, SiCL, SiC, L, LS, LFS, FSL, HC | Soil-science and reclamation logs |
| ASTM D2487 group names | Silty sand, Lean clay with sand | ASTM wording; the group symbol is filled in for you |
| CFEM names | silty CLAY, CLAY TILL | Canadian geotechnical wording |
| BS 5930 / EN ISO 14688 | sandy CLAY, MADE GROUND | UK-style logs |
| AASHTO M 145 | A-2-4, A-6 | Road and subgrade work |

- Set the project's **Soil classification** in **File › New project…** or **File › Project details…**: CSSC, USCS/CFEM, CSSC with USCS, ASTM D2487, BS 5930 or AASHTO. The status bar and the top of **Soil layers** show it; click **Classification: …** there to change it. The **Soil** and **Texture / soil name** lists and the layers table then offer only that system's names: a CSSC project lists just the 22 CSSC texture classes. A layer already logged in another system keeps its soil until you change it.
- Typed codes are read in that system. In a **CSSC** project, CL is clay loam and SC is sandy clay; a USCS symbol such as SM gets a note under the box. In a **USCS** project, CSSC codes are not read. **CSSC with USCS** takes both, e.g. `SiCL (CL)`.
- With no classification set, **CL and SC** mean the USCS symbols (lean clay, clayey sand), as before; for CSSC clay loam or sandy clay, pick it from the list or type the name.
- Changing the classification lists the layers that would read as another soil, and reads them again if you agree. **Check log** flags layers that are not in the project's classification, and a word written two ways across the project (`grey-brown` and `grey brown`).
- Case does not matter for CSSC codes: `sicl` reads as SiCL (silty clay loam). Silty clay is **SiC**.
- The log heading follows what you used: "CSSC texture classes", "CFEM / Modified USCS", or both.
- **Horizon (CSSC)** under **Soil science names** takes Ah, Bm, Ck and so on, and shows what each means.

### 3.5 Consistency, moisture and the other steps

- **Consistency:** Very soft (VS), Soft (S), Friable (F), Firm, Medium (M), Stiff (St), Very stiff (VSt), Hard (H), Frozen (FR). Granular soils use Very loose, Loose, Compact, Dense, Very dense. **Suggest from tests** proposes one from the SPT N, pocket penetrometer or vane results in the layer.
- **Moisture:** Dry, Damp, Slightly moist, Moist, Very moist, Wet, Saturated.
- **Modifiers:** silty, sandy, some sand, trace gravel, fine grained and so on, written in the standard order.
- **Other features:** rootlets, oxide staining, gypsum crystals, sand lenses, cobbles and others, or your own words. **Save as a button** keeps your own words as a button.
- **Origin:** Topsoil, Fill, Lacustrine, Alluvium, Glacial till, Glaciofluvial, Aeolian, Bedrock. Most print as a tag such as (TILL).

Codes can be typed without commas when they follow the soil: `SiC VSt wet`.

### 3.6 Samples, SPT and core

On **Samples & lab**, add a row per sample with its depth and method: SS split spoon (SPT), ST Shelby tube, G grab, J jar, A auger cuttings, B bag, C rock core.

- **SPT:** enter blows for each 150 mm. N is worked out (2nd + 3rd), and N60 and (N1)60 when the energy ratio is set.
- **Core:** recovery % and RQD.
- **Purpose / analyses:** BTEX and PHC F1–F4, metals, salinity, grain size and others, for the lab request and supplies.
- **Remarks:** print under the sample name on the log (section 4.2).
- **Add sample** (Boreholes menu) adds one fast from anywhere.

### 3.7 Field and lab tests

The tests table holds water content, plastic and liquid limits (PI and the lab class are worked out), pocket penetrometer, field vane, sulphate (with its CSA A23.1 class), VOC headspace (ppm) and LEL (%). **Add curve** stores a grain-size curve, from which the CSSC texture and the gravel, sand and fines fractions are worked out.

### 3.8 EC readings and observations

- **EC readings (dS/m):** their own table under Samples, each with a depth and a remark. They draw in the log's EC column, in a style you choose (section 4.2).
- **VOC readings (ppm):** their own table under Samples too, for a reading taken at a depth without bagging a sample. They draw in the log's VOC graph together with the samples' headspace VOC. VOC entered on a sample works as before, and the VOC map, cross-section and highest-reading tables still use sample VOC only.
- **Observations:** odour, staining, sheen, free product, seepage, caving, cobbles, roots, fill debris, hard drilling and other notes, each with a strength (slight, moderate, strong). Tie one to a layer, or give it its own depths. The **Observations** table lists them all for editing.
- **Drilling note** (Boreholes menu) records a timed note while drilling.

### 3.9 Groundwater and the standpipe

- **Groundwater** readings: seepage while drilling, upon completion, standpipe reading, or seepage; each with a date, a depth, and whether it was measured from the ground or the top of the standpipe (the stick-up is subtracted). Below ground and elevation are worked out.
- Tick **Dry upon completion** when no water was seen, and enter **Slough upon completion** if the hole caved.
- **Standpipe / monitoring well:** tick **Installed**, then enter the pipe, screen top and bottom, slot size, stick-up and the annulus materials (sand pack, bentonite seal, cuttings). It draws beside the soil column.
- **Project › Monitoring round…** enters a round of water levels for every well at once.

## 4. The borehole log

The log draws itself from what you entered; you choose its columns and style, check it, print it, then issue it so it can no longer change by accident.

### 4.1 Reading the log

From left to right: depth, elevation, the soil symbol column, the standpipe, the description, observations, samples (name, type, N), the test graphs, and water levels. Hover a mark to see its values; click a description to edit it in place.

Test columns appear only when the borehole has that data: SPT N graph, shear strength (pocket penetrometer, vane), water content with Atterberg limits, VOC (ppm), a chosen lab result, sulphate, EC readings and your own graphs.

### 4.2 Columns and layout

- **Tools › Log columns…** sets each column to Auto (shown when there is data), Always or Never. The presets are **Essential**, **Standard** and **Everything with data**.
- **Layout** sets text size, the width of the soil and graph columns, and how each graph draws:
  - **SPT N:** line, points, bars or steps.
  - **VOC:** line, bars, points or area (log scale).
  - **EC readings:** numbers at their depths, or points, line, bars or steps with the values beside.
  - **Samples:** standard symbols, small icons or type codes.
  - **Standpipe:** beside the soil column, or before the graphs.
- **Tools › Graphs…** adds your own graphs of any result.
- **Soil symbols:** USGS FGDC (official patterns), CFEM, ASTM gINT style, CSSC texture patterns or BS 5930. Logs can be in colour or black and white.
- Text never overlaps: sample names, remarks, observations and EC values move down out of each other's way, with a thin leader back to their depth, and lines stop at the text.

### 4.3 The checker

**Boreholes › Check log** lists what is missing or doubtful: empty header fields, missing coordinates or elevation, layers without a soil type, depth, consistency or moisture, gaps or overlaps between layers, samples below the end of the hole, no groundwater recorded (tick **Dry upon completion** if none), and an incomplete standpipe. Problems also show as you type, in red on the field or table cell. Clear every item before marking a log ready for review.

### 4.4 Printing

| Command | Gives you |
| --- | --- |
| **Reports › This log (PDF)** (**Ctrl+P**) | The selected borehole, with your title block |
| **Reports › All logs in the project (PDF)** | Every log, one after another |
| **Reports › Report appendix (PDF)…** | Logs plus key sheets, ready for a report appendix |
| **Reports › Location plan (PDF)** | A site plan of the boreholes |
| **File › Export Excel workbook…** | The project as a formatted Excel workbook with logs and a key sheet |

Use **View › PDF preview** (**Ctrl+3**) to see page breaks first. Long boreholes run over several pages; page depth can be fixed (1.5 m to 20 m a page) or fitted to each borehole: a shallow hole fills the page, down to 1.5 m (5 ft) a page, marked every 0.1 m.

### 4.5 Review, issue and revise

1. **Boreholes › Mark ready for review** when the logger is done.
2. The reviewer reads the log and leaves **Comments** on layers or samples; the logger fixes and resolves them.
3. **Boreholes › Issue…** locks the log and records who issued it and when. An issued log prints without the DRAFT watermark and cannot be edited by accident.
4. To change an issued log: **Boreholes › Revise**. This starts a new revision; **History** keeps every change with its date and author.

## 5. Tables, imports and exports

The **Tables** page edits every borehole's data like a spreadsheet, and the File menu moves data in and out in Excel, lab, AGS and GIS formats.

### 5.1 Data tables

**Tables** has one sheet per kind of data: **Soil layers**, **Samples & SPT**, **Field & lab tests**, **EC readings**, **Observations** and **Water levels**. Show the whole project or one borehole.

- Type in a cell and press Enter; copy and paste blocks to and from Excel.
- The soil type cell reads names as well as symbols ("silty sand" gives SM). The **Soil name** column takes any naming system, including CSSC codes such as `SiCL`.
- Cells with a problem are outlined, with the reason on hover.
- **Add row** adds to the selected borehole. Rows sort by depth.
- **View › Attribute table in a new window** opens a table in its own window; edits in any window merge with the others.

### 5.2 Import from Excel

**File › Import Excel into this project…** reads `.xlsx`, `.xls`, `.csv` and `.ags` (from gINT or HoleBASE). **Download template** gives a sheet with the expected columns. The importer matches headings it recognises (depth, soil, colour, moisture, blows and so on) and shows what it will add before writing anything.

Tick **Lab results only** to add test values to existing samples (matched by sample number, else depth within 0.15 m) instead of replacing samples.

### 5.3 Import lab results

**File › Import lab results into this project…** reads several files at once:

- **Spreadsheets (CSV, Excel):** one row per result (sample ID, analyte, result, unit), one row per sample, or one column per sample.
- **PDF reports:** SRC (Saskatchewan Research Council) and similar layouts, including particle-size (laser diffraction) attachments, which become grain-size curves.

Each lab sample ID (for example "BH25-07 1.5-2.0") is matched to a borehole and sample by name, then by sample number or depth. Every match is shown, and can be changed, before anything is written. Results in µg/L, mg/L, dS/m and µS/cm are converted. Values below detection ("<0.05") are kept as non-detects.

**Not yet supported:** ALS Certificate of Analysis PDFs. ALS spreadsheet exports may work when their headings match; send a sample file to have ALS layouts added.

### 5.4 Exports

| Command | Output |
| --- | --- |
| **File › Export this borehole (.bh)…** | One borehole to send |
| **File › Export Excel workbook…** | Formatted logs and key sheet |
| **File › Export all data (Excel)…** | Every table, plain, for analysis |
| **File › Export AGS 4…** | AGS 4 for gINT, HoleBASE and other software |
| **File › Export GIS…** | Borehole locations and layers for GIS (for example ArcGIS, QGIS) |

## 6. Lab, Water and Soil pages

These pages turn the project's results into summaries, maps and tables for reporting; each opens with summary tiles and shows one view at a time.

### 6.1 Lab (Lab & contamination)

- **Results:** every analyte by sample, with guideline exceedances highlighted. Set the guideline values for the project so exceedances and the map outlines use them.
- **Map beside a ranked list:** where the highest results are, sample by sample.
- **Delineation** shows which boreholes bound an impacted area; **Quality control** flags raised detection limits, holding times and cooler temperatures read from lab reports.
- **Grain size and particle size:** fractions, CSSC texture, D10 to D90, Cu and Cc, the texture triangle and the plasticity chart.
- **Groundwater chemistry** tables for well samples; re-importing a groundwater report updates them.
- **VOC (headspace)** screening across the site, with a threshold you set.

### 6.2 Water (Groundwater)

- Summary tiles, an overview of the water table, the flow direction dial and the wells.
- **Monitoring rounds:** water levels for every well on a date (**Project › Monitoring round…**), with elevations worked out from the stick-up and the top-of-casing elevation.
- **Flow direction** from three or more wells, with its uncertainty; the flow arrow can be shown on maps.
- Water-table contours on the map (Map › Contents).

### 6.3 Soil

Soil classification across the project: CSSC orders and great groups, horizons, texture classes from grain size, and soil-science graphs. Use it for reclamation and soil-survey style reporting.

## 7. The Map

The Map page is a small GIS: every layer is listed in **Contents** on the left, the tools run along the top, and the basemap is satellite imagery unless you pick another.

### 7.1 Map tools

| Tool | Use |
| --- | --- |
| **Explore** | Move (drag) and zoom (scroll) |
| **Select** | Pick shapes or boreholes, by box or by values and location |
| **Identify** | Click anything to see its details |
| **Measure** | Distances and areas |
| **Section line** | Draw the line for a cross-section (section 10) |
| **Add data** | Borehole locations, site shapes (GeoJSON, KML, DXF), imagery, GIS files and online map services |
| **Edit** | Draw and edit shapes, with snapping, typed points, rectangles and circles |
| **Plan** | The Phase II drilling plan tools (section 8) |
| **Table** | The attribute table of the selected layer |
| **Toolbox** | GIS tools (section 9) |
| **Basemap / Layout** | Basemap choice, enhancement and map page layout |
| **Find a place** (top right) | LSD, quarter, section, UWI, latitude and longitude, or UTM |

### 7.2 Contents

Every layer, with its legend under it: boreholes and wells, labels, water elevations, results, section line, flow arrow, water-table contours, the drilling plan, site shapes, imagery, the coordinate grid, site drawing and basemap. Tick a layer on or off; right-click for its options (zoom to, symbology, labels, filter, remove); double-click for its properties. Drag Toolbox layers to change which draws on top.

### 7.3 Basemaps and imagery

- **Basemap:** Esri satellite imagery (default), OpenStreetMap streets, Esri topographic, light grey for printing, or Apple Maps (needs a MapKit key from an Apple Developer account).
- **Enhance imagery** (Basemap panel): automatic sharpening and contrast on whatever imagery is shown. The map credit line then says "Enhanced". It brings out what was photographed and adds nothing.
- **Toolbox › Find satellite imagery** lists every dated picture of the site:
  - Every Esri World Imagery Wayback picture since 2014, with the date taken, sharpness (for example 30 cm), position accuracy and source.
  - In Saskatchewan, every provincial air photo flight (FlySask / SGIC), by year, up to 30 cm.
  - **Show on map** makes any of them the basemap, on the map, plan and printed maps, with its date in the credit line. Basemap › Satellite imagery (Esri) goes back to today.
  - SGIC photos are licensed as backgrounds: ask SGIC before handing copies to clients.
- **Add imagery…** (Project menu) places your own drone orthomosaic or other GeoTIFF on the map, reprojected to the project.

### 7.4 Oilfield layers

- **Add-ons › Map data › Oilfield: Alberta / Saskatchewan › Add** downloads the province's published wells, pipelines, flowlines, facilities, spills and orphan sites once (Saskatchewan: about 2 minutes and 40 MB; Alberta: about 210 MB and needs 1.6 GB free while unpacking).
- Tick them under **Oilfield: whole province** in Contents. Wells show by status: black in use, grey suspended, hollow abandoned. Zoom in past about 1: 150 000 for them to draw.
- Click a well or line for its details, production, and **Use as well centre**. The oilfield search (Map › Plan) searches around a place.

### 7.5 Site drawing, shapes and labels

- **Project › Site drawing…** places a scanned or CAD site plan under the boreholes, lined up by two or more points.
- **Project › Import locations…** reads borehole coordinates from CSV or Excel; **Import shapes…** reads GeoJSON, KML, DXF or a table of coordinates.
- **Symbology and labels:** colour, size, hatches, line types and point shapes per layer, or by a field's values; saved styles can be reused.

## 8. Phase II drilling plan

The **Plan** page builds a drilling plan from a few answers: where the well centre and access are, which areas of concern exist, and your company's checklist rules. It then carries the plan through locates, sampling, supplies and the ground disturbance package.

### 8.1 Make the plan

1. Open **Plan** on the rail. Find the site with **Find a place**: LSD (`LSD 8-12-49-2 W4`), quarter, section, UWI, latitude and longitude, or UTM. Alberta and Saskatchewan boundaries can be exact.
2. **Well centre:** click it on the map, type its coordinates in the box beside the tool (latitude and longitude, UTM, or an LSD, which gives the LSD's middle and is flagged as approximate), or use **Use as well centre** on an oilfield well. A lease can have several well centres.
3. **Access:** click where the access road comes onto the site; patterns turn to match it.
4. **Answer the questions:** controls, well centre, DWDA, flare pit, aboveground tank, underground tank, spill, EM anomaly. Click each area on the map when asked; **Skip** leaves one out.
5. **Make the plan.** Holes are placed by the checklist rules (counts, depths, search patterns, holes kept off located lines, flare pits at least 45 m from a well centre). Each planned hole is a real borehole you later log.
6. Adjust: drag holes, **Add hole**, **Delete**, **Add area**, or lay out a **Grid**, **Along a line** or a **Ring**.

### 8.2 Locates

- Upload One Call tickets, SaskEnergy records, locate sheets, ground disturbance forms and line files. The app reads the ticket details and lines, then shows them for checking before they are placed.
- Draw **Lines** and **Located areas** by hand; set each line's type, name, colour and width. The hand-expose distance can be shown around lines.

### 8.3 Sampling and supplies

- The sample grid sets which analyses each hole and depth gets (for example 10 cm samples, controls on hold), with Excel in and out.
- The supply calculator counts containers by analysis and lists holding times.

### 8.4 Outputs

- A printed ground disturbance package (locate sheets, plan map, checklist).
- **Show the plan on report maps** (Contents) puts planned holes, well centres and lines on printed maps, with your symbols and labels.

## 9. Toolbox, GIS engines and Add-ons

The **Toolbox** runs GIS analyses on your data and adds the results as map layers. Most tools need the free GIS engines, installed once from Add-ons.

### 9.1 Running a tool

1. On the Map, Lab or Section page, open **Toolbox**. Browse by category, search by name, or pick from **Recent**.
2. The tool opens in the side panel: what it does, its **Input**, its **Parameters** and its **Output**.
3. Click **Run**. A progress bar shows; **Cancel** stops it. The result is added as a layer, with a summary under the tool.
4. **History** lists every run; click one to see its settings and messages.

### 9.2 Tool groups

| Category | Examples |
| --- | --- |
| Interpolation | Contour a result or water level from the boreholes (GRASS, kriging with PyKrige and GSTools, GDAL); 3D interpolation along a section |
| Water | Groundwater flow, water-level change, catchments, where water runs from a point, flood screening, wetland screening |
| Contamination | Impacted soil volume, chance over the guideline, where to drill next, back-tracing |
| Sampling | Sample spacing, Thiessen areas |
| Soil | Soil unit maps |
| Terrain | Elevation maps from a file or the boreholes, fix bad spots, find trees, 3D models (GLB, STL, OBJ), profiles, cut and fill |
| Analysis and Raster | Raster calculator, reclassify, zonal statistics, filters, georeferencing; all 459 WhiteboxTools tools |
| Open data | Lidar elevation (NRCan HRDEM), Canadian Wetland Inventory, surface water seen by satellite, **Find satellite imagery** |
| Coordinates | Convert coordinates, check and convert borehole coordinates, add a GIS file in any coordinate system |
| Export | GIS files, GeoTIFF and GeoPackage |

**Find satellite imagery** and a few others need no engines; the rest say **Needs the GIS engines › Install…** until they are installed.

### 9.3 Add-ons

**Add-ons** (rail or Tools menu) holds what is installed separately:

- **GIS engines:** GRASS GIS, GDAL, PyKrige, GSTools and WhiteboxTools, with a space check, progress, pause and cancel.
- **Toolbox sets:** switch tool groups on or off (interpolation methods, terrain, raster, surface water, wetlands, streams, landforms, lidar, Canadian open data).
- **Map data:** the Alberta and Saskatchewan oilfield layers (section 7.4).
- **Themes, map symbols and guideline packs.**

When an add-on needs the app restarted, Add-ons says so.

## 10. Cross-sections, 3D and Outputs

Sections and 3D views are drawn from the logged boreholes; **Outputs** assembles maps, sections, logs and tables into report pages.

### 10.1 Cross-sections

1. On the Map, choose **Section line** and click along the line (A to A′); double-click or Enter ends it. Or pick boreholes for the section.
2. Open **Section** on the rail. The boreholes stand at their true positions along the line, with soil columns, units joined between them, water levels and (optionally) a contaminant plume.
3. Options: horizontal scale, vertical exaggeration, black and white, and which items show (interpreted units, water table, results). Set **Show boreholes within** to include holes near the line.
4. **Help › Tutorial: cross-section** walks through it on an example.

### 10.2 Model and 3D

- **Model:** a groundwater model (MODFLOW 6) built from the site, with calibration to measured heads. **Help › Tutorial: groundwater model** walks through it.
- **3D:** boreholes, units, the water table and an elevation layer in 3D, with the orthophoto draped and trees if found. Elevation can be saved as a 3D model (GLB, STL or OBJ) from the Toolbox.

### 10.3 Outputs (report editor)

- **Outputs** (rail) or **Reports › Report editor** lays out report pages: maps, sections, logs, graphs, tables and photos, with your title block.
- Add pages, pick what each shows, and save the set; saved outputs keep their pages as they were.
- Print to PDF, or export the pages for a report.

## 11. Settings and company setup

Set the company details once per computer; they print on every log. Everything else can be changed any time.

| Setting | Where | Notes |
| --- | --- | --- |
| Company name, logo, initials | **Tools › Company, logo and initials…** | Logo prints in the title block; initials fill Logged by and Reviewed by |
| Project number label | Settings | For example "Project No." or "Job #" |
| Units | Settings | Metres or feet; SPT increments follow (150 mm or 6 in) |
| Soil symbols and log style | Settings | FGDC, CFEM, ASTM, CSSC or BS 5930 patterns; colour or black and white |
| Log columns and layout | **Tools › Log columns…**, Layout | Section 4.2 |
| Your own buttons | **Your buttons…** in the layer editor | Your soil types, modifiers and features first |
| Coordinate system | Project settings | UTM zone from the boreholes, or any PROJ system |
| Field mode | **View › Field mode (large controls)** | Bigger buttons for gloves and tablets |
| Themes | Add-ons | Colour themes for the app |

**File › Back up everything (.bhlog)** also saves the company settings, so a new computer can be set up by opening the backup.

## 12. Quick reference

Keep this page open in the field. On a Mac, Ctrl is ⌘.

### 12.1 Keyboard shortcuts

| Keys | Does |
| --- | --- |
| Ctrl+K | Find anything (commands, pages, boreholes) |
| Ctrl+N | New borehole |
| Ctrl+S / Ctrl+Shift+S | Save project / Save project as |
| Ctrl+O | Open a file |
| Ctrl+Z / Ctrl+Y | Undo / Redo |
| Ctrl+L | Log step by step |
| Ctrl+1 / 2 / 3 | Log & data / Full log / PDF preview |
| Ctrl+P | This log as PDF |
| Ctrl+F | Find |
| Ctrl+Shift+N | Open this page in a new window |
| Ctrl+, | Settings |
| F1 | Keyboard shortcuts |
| Enter / Esc | In a type-the-layer box: apply / cancel |

### 12.2 Field codes

| Code | Means | Code | Means |
| --- | --- | --- | --- |
| VS | Very soft | Si | Silt (CSSC) |
| S | Soft | SiL | Silt loam |
| F | Friable | SiCL | Silty clay loam |
| M | Medium | SiC | Silty clay |
| St | Stiff | L | Loam |
| VSt | Very stiff | LS / LFS | Loamy sand / loamy fine sand |
| H | Hard | SL / FSL | Sandy loam / fine sandy loam |
| FR | Frozen | HC | Heavy clay |
| SS | Split spoon (SPT) | G | Grab sample |
| ST | Shelby tube | J | Jar |
| A | Auger cuttings | B | Bag (bulk) |
| C | Rock core | TOP / FILL / PT | Topsoil / fill / peat |

Moisture words: Dry, Damp, Slightly moist, Moist, Very moist, Wet, Saturated.

### 12.3 Typing a layer: patterns that work

```
0-0.3 TOP
0.3-1.2 CL silty, trace sand, firm, moist, brown
1.2-3.5 SP fine to medium grained, trace silt, compact, moist, brown
3.5-4.0 SiCL, St, moist, dark grey
4.0-6.0 CLAY (CI) sandy, trace gravel, stiff, moist, grey (TILL)
```

### 12.4 Coordinates the app reads

Latitude and longitude (`53.2735, -110.0412` or degrees, minutes and seconds), UTM (`12U 560152 5894126` or `UTM 12 560152 5894126`), and legal land descriptions (`LSD 8-12-49-2 W4`, `NE 10-52-25 W4M`).

## 13. Standard operating procedures

Four procedures cover the life of a log: logging in the field, checking in the office, issuing, and combining several people's work.

### 13.1 SOP: field day

**Before leaving the office**

- [ ] Update the app (**Help › Check for updates…**) and charge the laptop or tablet.
- [ ] Open the project and confirm the plan, borehole names and well centres (section 8).
- [ ] Save the project file (**Ctrl+S**) so the office has the starting copy.

**At each borehole**

- [ ] **New borehole** (or open the planned one), then fill in Details: date, logger, contractor, rig, method, hammer.
- [ ] Record coordinates (GPS) and the ground elevation, or note that they come from the survey.
- [ ] Log each layer as it comes up: type it (`1.2-3.5 SiCL, St, moist, brown`) or use the step buttons.
- [ ] Add each sample as it is taken: depth, method, blows, purpose, remarks.
- [ ] Note observations (odour, staining, sheen, seepage) with their depth and strength, and VOC headspace and EC readings.
- [ ] At the end: depth reached and the termination reason, groundwater on completion (or **Dry upon completion**), slough, and the standpipe details.
- [ ] Add photos.

**End of day**

- [ ] Run **Boreholes › Check log** on each borehole and fix what you can.
- [ ] Save the project (**Ctrl+S**) and send the `.bhp` to the office, or to the person combining the project (13.4).

### 13.2 SOP: office QA

1. Open or combine the field files (13.4). Load the lab results (**File › Import lab results…**) and check every match before importing.
2. Run the checker on every borehole; fix gaps and overlaps, missing soil types, consistency and moisture.
3. Check descriptions read correctly on the log, the symbols match the soil, and the test graphs make sense against the descriptions (for example SPT N against compactness).
4. Confirm coordinates on the Map against the site drawing or imagery, and elevations against the survey.
5. Set the log columns and layout for the report (section 4.2), then check **PDF preview** for page breaks.
6. **Mark ready for review.**
7. Back up weekly: **File › Back up everything (.bhlog)**.

### 13.3 SOP: review and issue

1. The reviewer opens the log, reads it against the field notes and photos, and leaves **Comments** on any layer or sample.
2. The logger answers each comment, fixes the log, and resolves the comment.
3. When no comments are open and the checker is clear, the reviewer chooses **Boreholes › Issue…**. The log locks and prints without DRAFT.
4. Print the final PDFs (**Reports › All logs in the project (PDF)** or **Report appendix**) and save the project file to the job folder.
5. A later change goes through **Boreholes › Revise**, which starts a new revision; **History** keeps the record.

&#91;embedded content: log status · draft, review, issued\]

Comments send a log back to draft until they are fixed; once issued, only Revise opens it again, as a new revision.

### 13.4 SOP: several people on one project

1. **One person owns the master project file.** Everyone else works on a copy of it.
2. **Agree borehole names before drilling** and give each person their own holes (BH25-01 to 05 for one, 06 to 10 for the other).
3. Each person logs only their holes, then saves and sends their `.bhp`.
4. The owner opens the master and uses **File › Add boreholes from another file…** for each colleague's file. New and newer boreholes are ticked; check the **Older** and **Same** rows are what you expect.
5. The owner saves the master and sends it back to everyone, who open it (**File › Open…**) to replace their copy.
6. Never edit the same borehole on two computers at once: the copy you bring in replaces the other, field by field changes are not merged.

## 14. Troubleshooting and FAQ

Most problems have a message in the app; these are the common ones and what to do.

| Problem | What to do |
| --- | --- |
| A menu command does nothing, or a small "Choose file…" prompt appears | Click **Choose file…**. Menu-bar commands can't open a file picker on their own; update to 0.4.2 or later. |
| Add boreholes from another file brings nothing in | Look at the **Here** column: if every row says Same or Older, nothing is ticked. Tick the ones you want. |
| The checker says a layer has no soil type | Pick a soil from the Soil list (any system counts, including CSSC), or type it. |
| "CL" was read as lean clay, not clay loam | CL and SC always mean the USCS symbols. Pick CSSC clay loam or sandy clay from the list. |
| Opening a project replaced my work | Opening a `.bhp` replaces that project with the file. Restore from your `.bhlog` backup or the colleague's newer file, and next time use **Add boreholes from another file** instead. |
| The log cannot be edited | It is issued. Use **Boreholes › Revise**. |
| A Toolbox tool is greyed out | It needs the GIS engines: **Add-ons › GIS engines › Install**. |
| Oilfield wells do not show | Download the province in **Add-ons › Map data**, tick the layers in Contents, and zoom in closer than about 1:150 000. |
| Map imagery is blurry | Zoom to the site, try **Enhance imagery**, or use **Find satellite imagery** for a sharper dated picture. Nothing is sharper than its source (often 30 to 50 cm). |
| Lab results did not import | Check the sample IDs match borehole names and sample numbers, and fix matches in the import window. ALS PDF reports are not read yet (section 5.3). |
| Windows warns about the installer | It is not code-signed: choose **More info › Run anyway**. |
| Not enough disk space | Downloads (oilfield, GIS engines) check space first and say how much is needed. Free space and try again. |

**Where is my data?** In the app's storage on your computer, saved as you type. Project files and backups are copies you control; keep them in the job folder.

## 15. Video walkthroughs

Short videos of the real app, each narrated, recorded on the fictional oil lease example (**Tools › Load example**) so no client data appears. They are made from scripts in the `videos` folder of the source code, so they can be made again when the app changes.

### 15.1 A tour of the app

<video controls preload="none" poster="video/v01-tour.jpg" src="video/v01-tour.mp4"></video>

1:35. The menus, the toolbar, the pages on the rail and Find anything, on the example project.

### 15.2 Your first borehole

<video controls preload="none" poster="video/v02-first-borehole.jpg" src="video/v02-first-borehole.mp4"></video>

1:02. New borehole, its drilling details, the date, and placing it with coordinates and elevation.

### 15.3 Logging soil fast

<video controls preload="none" poster="video/v03-soil.jpg" src="video/v03-soil.mp4"></video>

2:03. Typing whole layers, CSSC and field codes, the step buttons, Same as layer above, Part of the unit above, editing on the log.

### 15.4 Samples, SPT and tests

<video controls preload="none" poster="video/v04-samples.jpg" src="video/v04-samples.mp4"></video>

1:33. Samples with blow counts and N, field and lab tests with VOC, and observations at depth.

### 15.5 Water and wells

<video controls preload="none" poster="video/v05-water.jpg" src="video/v05-water.mp4"></video>

1:04. A groundwater reading, dry on completion, and a standpipe with its typical completion.

### 15.7 Printing logs

<video controls preload="none" poster="video/v07-printing.jpg" src="video/v07-printing.mp4"></video>

0:59. Log columns, the page layout, PDF preview, and the PDF and report commands.

### 15.13 Cross-sections and plumes

<video controls preload="none" poster="video/v13-section.jpg" src="video/v13-section.mp4"></video>

2:35. The section line, measured against interpreted, and how each interpolation method fills the gaps: model-guided, data only, kriging, inverse distance, natural neighbour, indicator kriging and automatic.

### 15.14 The groundwater model

<video controls preload="none" poster="video/v14-model.jpg" src="video/v14-model.mp4"></video>

1:49. MODFLOW 6 from the logs: set-up, calibration and how to judge the fit, a what-if on recharge, transport, the plume on the section and in 3D.

### 15.15 Outputs for the report

<video controls preload="none" poster="video/v15-outputs.jpg" src="video/v15-outputs.mp4"></video>

1:25. Pages that fill themselves, editable figures, renaming and adding pages, templates, and one PDF for the appendix.

### Still to come

| # | Video | Shows |
| --- | --- | --- |
| 6 | Check, review and issue | The checker, comments, issue, revise, history |
| 8 | Working as a team | Sending files, Add boreholes from another file |
| 9 | Lab results | Importing results, matching, the Lab page |
| 10 | The map and imagery | Contents, basemaps, Find satellite imagery, Enhance imagery, oilfield layers |
| 11 | The drilling plan | Find a place, well centre, questions, make the plan, locates |
| 12 | Toolbox basics | Running a tool, outputs, history, add-ons |

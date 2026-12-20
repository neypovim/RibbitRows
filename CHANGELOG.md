# Changelog

## 0.5.0

- Counters without a chart: a knitting project can have counters of its own, for example for a sleeve or a scarf. The number of rows, the stitches in every row and the side of row 1 are optional, and counting can start at any row.
- Counters: the current row is shown in large numbers, with undo. Without a number of stitches, only rows are counted.
- Counters: they have marks, like charts. Without a number of rows, a mark that repeats has no end, unless one is set.
- Yarn and parts: a saved calculation lists its parts with their rows and stitches, and starts a counter for each one that is knitted. Two sleeves have two counters. Stitches are counted only in straight parts, and that can be turned off.
- Yarn and parts: when a calculation changes, a counter that has started keeps its numbers until you choose "Update" or "Keep". A note says what is different and what it means for the current row. No complete row is lost. Counters that have not started follow the calculation.
- Projects: the card of a project shows its counters, too. Once a project has counters, every row weighs the same in its percentage.
- Backups include counters. A backup is written as version 6 only if a project has counters, and as version 3, 4 or 5 otherwise. Versions 1 to 6 can be imported.
- Import: when a project is already on the device, a warning says if the backup has no counters and taking it would delete those on the device.
- Charts are now called "Pattern charts", the yarn calculator is called "Yarn and parts calculator", and its pieces are called parts.
- The data on the device is upgraded when this version is first opened. Version 0.4.1 then asks to be updated, and older versions should not be used any more: their backups leave counters out.

## 0.4.1

- Create chart from picture: the preview scrolls with the page, so that it no longer covers the form on a phone.
- Projects: the buttons of a chart have a new layout. "Open" has the full width, the others are in two columns, and "Delete" is alone below them.
- Counter: a phone on its side remembers its own place for the panel, apart from the upright one. Until it is moved there, the panel is on the left.
- Counter: the panel has two smaller sizes, compact and minimal, that leave more room for the chart. The minimal panel has the tools in a menu. The size is remembered on the device, separately for a phone on its side.
- Counter: a mark is shown as one short line, and a button shows the whole text.
- If a newer version of the app has already upgraded the data on the device, an older one asks to be updated, and changes and exports nothing until then. This protects backups from being incomplete.

## 0.4.0

- Embroidery: every color of a chart can have a thread code, from any manufacturer. The "Threads" button in the cell editor lists all colors, and adds up the stitches of colors with the same code. The legend shows the codes.
- Embroidery: for charts that are pictures, a list of threads can be typed in by hand, with a code, a name or symbol, and the number of crosses.
- Embroidery: a chart made from a picture can have up to 32 colors. The number to start with is still 6, and knitting still has at most 12.
- Cross-stitch calculator: estimates the thread for an embroidery chart, in meters and skeins for each thread, and the skeins to buy in total. It is an estimate for full crosses only: backstitch, French knots and half stitches are not counted.
- Cross-stitch calculator: a calculation can be saved to the project. It keeps its own copy of the crosses, and a hint says when the chart has changed since.
- Backups include thread codes, lists of threads and saved cross-stitch calculations. A backup is written as version 5 only if a project has any of these, and as version 3 or 4 otherwise. Versions 1 to 5 can be imported.
- Import: when a project is already on the device, the number of threads in both versions is shown for embroidery before choosing one.
- The list of threads says how many colors are below, so that it does not look complete when it can be scrolled.
- Very small phones: the labels of the editor tools fit their buttons in Ukrainian, and words in the list of threads are not broken.

## 0.3.0

- Counter: marks remind you what to do in a row of a chart, once or every few rows. The "Marks" button adds, changes and deletes them.
- Counter: a mark is shown when its row is reached, as a card in the counter panel, or as a strip over the top of the chart when the panel has no room. It stays until it is dismissed or the row is left.
- Backups include marks. A backup is written as version 4 only if a chart has marks, and as version 3 otherwise. Versions 1 to 4 can be imported.
- Import: when a project is already on the device, the number of marks in both versions is shown before choosing one.

## 0.2.0

- Yarn calculator: messages name the missing number and where to enter it, and complete pieces are counted in a partial total while others are incomplete.
- Yarn calculator: a "Clear pieces" button, with undo, that keeps the yarn, gauges and swatch. "Reset everything" clears everything.
- Yarn calculator: a hint asks whether the swatch still fits after the yarn or gauge has changed.
- Cell editor: a tap paints exactly one cell, and zooms in first when the cells are too small. The tools have labels, and a hint says how to start.
- Cell editor: one "Replace color" button, with undo, instead of separate buttons for changing and merging colors.
- Cell editor: "Add color" opens the color picker first, and adds only the color that was chosen.
- The browser's tap highlight is replaced by the app's own pressed states.
- The version of the app is shown at the bottom of the projects page.
- Internal: a helper that reads the state of the storage, for future diagnostics. Nothing shows it yet.

## 0.1.0

- Initial published version.

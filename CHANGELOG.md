# Changelog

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

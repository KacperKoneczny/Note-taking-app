# Freeform Notes

A note-taking page with no fixed layout: click anywhere on the canvas and start typing. It runs locally in your browser, and notes are saved in the browser's storage.

## Running it

1. Install Microsoft's **Live Preview** extension in VS Code.
2. Open this folder in VS Code and open `index.html`.
3. Click the preview button in the top-right corner of the editor, or right-click `index.html` and choose **Show Preview**.
4. To use a normal browser (recommended), open the preview's menu and choose to open it in the browser, or change Live Preview's **Open Preview Target** setting to **External Browser**.

Always use the same browser and the same address (usually `http://127.0.0.1:3000`). Notes are stored separately for each browser and each address, so notes saved on `:3000` won't show up on `:3001`.

## Controls

| Action | How |
|---|---|
| Write | Click any empty spot and type |
| Stop typing | Click somewhere else, or press Escape |
| Move a box | Drag the bar that appears above it |
| Change a box's width | Drag its right edge |
| Delete a box | Click the bar above it to select it, then press Delete/Backspace. Empty boxes delete themselves. |
| Pan | Drag empty space, scroll the mouse wheel (Shift+wheel for sideways), Space+drag, or middle-button drag |
| Zoom | Cmd+wheel (Ctrl+wheel on Windows), or the − / 100% / + buttons |
| Dark / light mode | The ☀ / ☾ button at the top right. The app always opens in dark mode. |

Pasted text is pasted as plain text, so it matches your other notes.

### Drawing

| Action | How |
|---|---|
| Turn Draw mode on / off | **✎ Draw** at the top left, or press D (when you're not typing). Escape also turns it off. |
| Draw | Drag anywhere, even over text. A click leaves a dot. |
| Pen color | The round color buttons. The first one is white in dark mode and black in light mode. |
| Line thickness | The three dot buttons: thin, medium, thick |
| Erase | **Eraser**, then drag across a line to remove the whole line. Picking a color or thickness switches back to the pen. |
| Pan while drawing | Space+drag, middle-button drag or the mouse wheel. Cmd+wheel still zooms. |
| Undo a line or an eraser drag | Cmd+Z on a Mac, Ctrl+Z on Windows. Works with Draw mode on or off, as long as you're not typing in a text box. |
| Redo | Cmd+Shift+Z on a Mac, Ctrl+Shift+Z or Ctrl+Y on Windows |

One eraser drag is one undo step, however many lines it removed, and undo puts them back exactly where they were. You can undo the last 100 changes on the page you're looking at. Opening another page or reloading clears the undo history (your lines stay). Inside a text box, Cmd+Z undoes your typing as usual. To undo typing in a box you've clicked out of, click back into it first.

While Draw mode is on, the pen tools replace the formatting buttons in the toolbar, and clicking doesn't make a text box. Lines sit on top of the text, pan and zoom with it, and change shade when you switch between dark and light mode. Draw mode, the pen color and the thickness aren't saved: the app always opens with Draw mode off, the first color and the medium thickness.

On windows 1400 px wide or narrower, the ✎ Draw and ⊞ Table buttons only show their icon, so the toolbar still fits.

### Pages

The sidebar on the left lists your pages. Each page has its own notes and remembers where you were panned and zoomed to.

| Action | How |
|---|---|
| Open a page | Click it in the sidebar. The page you were on is saved first. |
| New page | **+ New page** at the top of the sidebar. It's added at the bottom of the list. |
| Rename a page | Double-click its name in the sidebar, or the page name in the middle of the toolbar. Enter or clicking away saves, Escape cancels. |
| Reorder pages | Drag a page up or down the list. Pages start in the order you made them. |
| Delete a page | Hover over it and click ✕, then confirm. Deleting your only page leaves a new empty one. |
| Hide / show the sidebar | The ☰ button at the top left. The sidebar is always showing when the app opens. |

### Formatting

The formatting buttons work on the text box you're typing in, and are greyed out otherwise. A button lights up when its formatting is on where the cursor is.

| Format | Button | Shortcut |
|---|---|---|
| Bold, italic, underline | **B**, *I*, U | Cmd+B, Cmd+I, Cmd+U |
| Strikethrough | S | Cmd+Shift+X |
| Big heading, small heading | H1, H2 (click again to undo) | Cmd+Option+1, Cmd+Option+2 |
| Normal text | ¶ | Cmd+Option+0 |
| Text size | − [16] +. Select text, type any size from 4 to 400 and press Enter (Escape cancels), or click − / + | Cmd+Shift+, (smaller), Cmd+Shift+. (bigger) |
| Bullet list | • | Cmd+Shift+8 |
| Numbered list | 1. | Cmd+Shift+7 |
| Checklist | ☑ (click a checkbox to tick it) | Cmd+Shift+9 |
| Text color, highlight | A, ab (select text first) | |
| Table | ⊞ Table, then pick a size | |

The size box always shows the size of the text where the cursor is. Normal text is 16 and H1 is about 26.

- **Lists:** Tab and Shift+Tab indent and outdent list items.
- **Tables:** Tab and Shift+Tab move between cells, and Tab in the last cell adds a row. While the cursor is in a table, the toolbar shows buttons to add or delete rows and columns, or delete the table.
- **Colors** are saved by name (like "red"), and each mode has its own shade, so colored text stays readable in dark and light mode.
- **Undo:** Cmd+Z doesn't undo ticking a checkbox or adding/deleting table rows and columns.

## Files

| File | What it does |
|---|---|
| `index.html` | Page layout: toolbar buttons, pages sidebar and canvas |
| `css/themes.css` | Colors, fonts and sizes as variables, for dark mode and light mode |
| `css/base.css` | Page-wide basics: background, text color, font |
| `css/toolbar.css` | The top bar: buttons, text size box, save status |
| `css/popovers.css` | The toolbar's pop-up menus: colors and the table size picker |
| `css/pages.css` | The pages sidebar, the page name in the toolbar, and the rename field |
| `css/canvas.css` | The canvas you pan and zoom |
| `css/textboxes.css` | Text boxes and their move and resize handles |
| `css/formatting.css` | Headings, lists, checklists and tables inside text boxes |
| `css/drawing.css` | Lines you draw, the pen tools in the toolbar, and the Draw mode cursors |
| `js/app.js` | Starts the app, connects the other files, handles autosave |
| `js/canvas.js` | Panning, zooming, and detecting clicks on empty space |
| `js/textboxes.js` | Creating, editing, moving, resizing and deleting text boxes, and swapping them when you open another page |
| `js/drawing.js` | Draw mode: the pen, the eraser, the pen tools, and swapping lines when you open another page |
| `js/history.js` | Undo and redo (Cmd+Z / Cmd+Shift+Z) for drawing |
| `js/storage.js` | All saving and loading |
| `js/pages.js` | The pages sidebar: opening, adding, renaming, reordering and deleting pages, plus the page name in the toolbar |
| `js/toolbar.js` | Formatting buttons, pop-up menus and keyboard shortcuts |
| `js/editing.js` | Small helpers shared by the formatting files |
| `js/colors.js` | Text colors and highlights |
| `js/lists.js` | Bullet lists, numbered lists and checklists |
| `js/tables.js` | Inserting and editing tables |
| `js/textsize.js` | The text size box |
| `js/theme.js` | The dark/light mode switch |

## Common changes

- **Colors and fonts:** the variables in `css/themes.css`. Dark mode is `:root`, light mode is `:root[data-theme="light"]`.
- **Sidebar width:** `--sidebar-width` in `css/themes.css`. Its background is `--sidebar-bg` (one for each mode).
- **Longest page name:** `MAX_NAME_LENGTH` in `js/pages.js`.
- **Add a color:** add its name to `COLOR_NAMES` in `js/colors.js`, then add `--text-<name>`, `--highlight-<name>` and `--pen-<name>` to both modes in `css/themes.css`. Text, highlights and the pen all use the same list.
- **Pen colors:** the `--pen-...` variables in `css/themes.css`. `--pen-default` is the first color button.
- **Line thicknesses, eraser size, line smoothing:** `PEN_SIZES`, `DEFAULT_SIZE`, `ERASER_RADIUS`, `SMOOTHING` and `MIN_POINT_GAP` at the top of `js/drawing.js`.
- **How many changes you can undo:** `MAX_STEPS` at the top of `js/history.js`.
- **Keyboard shortcuts:** `SHORTCUTS` in `js/toolbar.js`.
- **Largest table in the picker:** `MAX_TABLE_ROWS` and `MAX_TABLE_COLUMNS` in `js/tables.js`.
- **Smallest and largest text size:** `MIN_TEXT_SIZE` and `MAX_TEXT_SIZE` in `js/textsize.js`.
- **New box width, smallest box width:** `DEFAULT_WIDTH` and `MIN_WIDTH` at the top of `js/textboxes.js`.
- **Zoom limits and zoom speed:** `MIN_ZOOM`, `MAX_ZOOM`, `ZOOM_STEP` and `WHEEL_ZOOM_SPEED` at the top of `js/canvas.js`.
- **How long to wait before saving:** `SAVE_DELAY_MS` in `js/app.js`.
- **Adding a new style file:** add a `<link>` for it in `index.html`. Files lower in the list win when two rules clash, and `css/themes.css` must stay first because the others use its colors.

## Where notes are saved

Notes are saved in the browser's localStorage, about half a second after each change, and right away when you switch pages:

- `freeform-notes:pages` is the list of pages in the sidebar, in your order.
- `freeform-notes:page:<id>` holds one page as JSON: its text boxes, the lines you drew, and where you were panned and zoomed to.
- `freeform-notes:last-page` remembers which page was open, so it opens again next time.

Notes saved before the sidebar existed show up in the list automatically.

Clearing your browser's site data deletes your notes. A JSON export/import button for backups is planned (see below).

To look at the saved data, open the browser's developer tools and go to Application → Local Storage (Chrome) or Storage → Local Storage (Firefox).

## Roadmap

1. ✅ Canvas and text boxes: dark background, pan and zoom, create/move/resize/delete boxes, autosave
2. ✅ Dark/light mode switch and formatting toolbar: bold, italic, underline, strikethrough, headings, lists, checklists, text color, highlight, tables
3. ✅ Pages sidebar: multiple note pages you can create, rename, reorder, delete and switch between
4. ✅ Drawing: Draw mode with a pen in several colors and thicknesses, and an eraser
5. Export and polish: PDF export, JSON export/import, undo/redo for text boxes (drawing already has it), "jump back to my notes" button

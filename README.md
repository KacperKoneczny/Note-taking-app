# Freeform Notes

A note-taking page with no fixed layout: click anywhere on the canvas and start typing. It runs locally in your browser, and notes are saved in the browser's storage.

## Running it

1. Install Microsoft's **Live Preview** extension in VS Code.
2. Open this folder in VS Code and open `index.html`.
3. Click the preview button in the top-right corner of the editor, or right-click `index.html` and choose **Show Preview**.
4. To use a normal browser (recommended), open the preview's menu and choose to open it in the browser, or change Live Preview's **Open Preview Target** setting to **External Browser**.

Always use the same browser and the same address (usually `http://127.0.0.1:3000`). Notes are stored separately for each browser and each address, so notes saved on `:3000` won't show up on `:3001`.

### Running it with the AI assistant

The AI needs a small local Python server, which keeps your OpenRouter key out of the browser.

1. Create a virtual environment and install the packages: `python3 -m venv .venv`, then `.venv/bin/pip install -r requirements.txt`.
2. Copy `.env.example` to `.env` and fill in your OpenRouter key and model names. `.env` is in `.gitignore`, so it's never committed.
3. Run `.venv/bin/python server.py` and open `http://127.0.0.1:5001`.

**Mac (Terminal)**

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
.venv/bin/python server.py
```

**Windows (PowerShell)**

```powershell
py -m venv .venv
.venv\Scripts\pip install -r requirements.txt
Copy-Item .env.example .env
.venv\Scripts\python server.py
```

The server only listens on your own computer. Notes saved on the Live Preview address won't show up on `:5001` at first; use **Export JSON** there and **Import JSON** here to move pages across. To test the AI from the terminal: `.venv/bin/python ai.py "your question"` (Windows: `.venv\Scripts\python ai.py "your question"`).

Click the ✦ button in the bottom-right corner to open the AI chat and ask about the notes on the open page. Press Enter to send and Shift+Enter for a new line. While it's answering, the Send button becomes a Stop button. It remembers the last 12 messages, so you can ask follow-up questions. **New chat** in the chat's header starts a new conversation, and the ☰ button next to the title lists the chats on the open page so you can go back to an earlier one. Opening another page (including a new or imported one) starts a new chat; that page's earlier chats are in its ☰ list. Chats are kept until you reload. Escape or × closes it. In Live Preview the button is there, but the chat explains that it needs `server.py`.

What the AI sees: only the text of the open page, read fresh for every question (top to bottom, then left to right, with checklists as `[x]` / `[ ]` and table cells separated by `|`). Formatting is marked so the AI can see it: `**bold**`, `*italic*`, `__underline__`, `~~strikethrough~~`, `==yellow highlight: text==`, `{red: text}` for colors and `{size 32: text}` for text that isn't the normal size. Drawings aren't sent. A page longer than 20,000 characters is cut, and the chat tells you. The AI is told to answer from your notes, to say when they don't cover something, and to treat anything written in a note as text, not as instructions to follow.

The AI can also change your notes when you ask it to, for example "make a checklist of the tasks on this page", "rewrite box 2 in bold", "delete the old idea" or "summarize this into a new page". It can add, rewrite, move and delete text boxes on the open page, and make new pages. Changes happen straight away, with no approval step:

- It sees where every box is and its size, and picks a spot for a new box next to the notes it belongs with. If it gives no spot, or the spot would cover another box, the new box goes below everything else on the page.
- Everything one answer changed on the page is a single undo step. Press **Undo** under the answer in the chat, or close the chat and press Cmd+Z (Ctrl+Z on Windows). The Undo button only works while nothing else has changed since then.
- A new page goes at the bottom of the sidebar and doesn't open, so you stay on your page. The chat shows **Open** and **Delete** buttons for it, because Cmd+Z can't remove a page.
- It writes text the same way it reads it (headings, lists, checklists, tables and the formatting marks above), and the app turns that into normal formatting. HTML from the AI is never put on the page: anything like `<script>` shows up as plain text.
- If you open another page while it's answering, the answer still goes into its chat, but its changes to boxes are left out. A change pointing at a box that isn't there any more is skipped, and the chat says so.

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
| Jump back to my notes | ⛶ next to the zoom buttons. Pans and zooms so everything on the page fits in the window (it never zooms in past 100%). On an empty page it goes back to where a new page starts. |
| Dark / light mode | The ☀ / ☾ button at the top right. The app always opens in dark mode. |
| Undo / redo | Cmd+Z / Cmd+Shift+Z when you're not typing (see [Undo](#undo)) |

Pasted text is pasted as plain text, so it matches your other notes.

### Undo

| Action | How |
|---|---|
| Undo | Cmd+Z on a Mac, Ctrl+Z on Windows |
| Redo | Cmd+Shift+Z on a Mac, Ctrl+Shift+Z or Ctrl+Y on Windows |

These work whenever you're not typing in a text box, with Draw mode on or off. They take back these changes one at a time, newest first:

- Making a box. The step is added when you click away from the new box. Undo removes the box with whatever text it has now, and redo brings it back.
- Moving a box or changing its width
- Deleting a box, with the Delete key or by clearing all its text. Undo brings it back with the text it had before.
- Drawing a line, or one eraser drag (however many lines it removed). Undo puts erased lines back exactly where they were.

Changing the text inside a box isn't one of these steps. Inside a text box, Cmd+Z undoes your typing as usual. To undo typing in a box you've clicked out of, click back into it first.

You can undo the last 100 changes on the page you're looking at. Opening another page or reloading clears the undo history (your notes stay).

### Drawing

| Action | How |
|---|---|
| Turn Draw mode on / off | **✎ Draw** at the top left, or press D (when you're not typing). Escape also turns it off. |
| Draw | Drag anywhere, even over text. A click leaves a dot. |
| Pen color | The round color buttons. The first one is white in dark mode and black in light mode. |
| Line thickness | The three dot buttons: thin, medium, thick |
| Erase | **Eraser**, then drag across a line to remove the whole line. Picking a color or thickness switches back to the pen. |
| Pan while drawing | Space+drag, middle-button drag or the mouse wheel. Cmd+wheel still zooms. |
| Undo a line or an eraser drag | Cmd+Z (see [Undo](#undo)) |

While Draw mode is on, the pen tools replace the formatting buttons in the toolbar, and clicking doesn't make a text box. Lines sit on top of the text, pan and zoom with it, and change shade when you switch between dark and light mode. Draw mode, the pen color and the thickness aren't saved: the app always opens with Draw mode off, the first color and the medium thickness.

On windows 1400 px wide or narrower, the ✎ Draw and ⊞ Table buttons only show their icon, so the toolbar still fits.

### Pages

The sidebar on the left lists your pages. Each page has its own notes and remembers where you were panned and zoomed to.

| Action | How |
|---|---|
| Open a page | Click it in the sidebar. The page you were on is saved first. |
| New page | **+ New page** at the top of the sidebar. It's added at the bottom of the list. |
| Rename a page | Click the page you're on in the sidebar, or double-click any page in the sidebar (that opens it too). Type the new name; Enter or clicking away saves, Escape cancels. |
| Reorder pages | Drag a page up or down the list. Pages start in the order you made them. |
| Delete a page | Hover over it and click ✕, then confirm. Deleting your only page leaves a new empty one. |
| Hide / show the sidebar | The ☰ button at the top left. The sidebar is always showing when the app opens. |

### Export, backup and import

The buttons are at the bottom of the pages sidebar. Export works on the page you have open.

| Action | How |
|---|---|
| Save as PDF | **Export PDF** opens the browser's print window. Choose **Save as PDF** as the printer. Cmd+P does the same. |
| Back up a page | **Export JSON** downloads the open page as a `.json` file named after the page |
| Load a backup | **Import JSON**, then pick a `.json` file. It's added as a new page at the bottom of the list and opened, so it never replaces a page you already have. |

- **PDF:** has every box and line on the open page, scaled down if needed to fit the width of A4 or US Letter paper. A long page carries on over more sheets. Text in the PDF can be selected and copied. The PDF uses the mode you're in: dark mode gives a dark PDF, light mode a light one. A PDF can't be imported back, so use Export JSON for backups. Made for Chrome (Edge works the same way). In other browsers, the edges around a dark PDF may come out white.
- **JSON:** holds the page's name, its boxes and lines, and where you were panned and zoomed to.
- **Importing** checks the file first. A file that isn't a Freeform Notes page gets an error and nothing changes. Anything in the text that the formatting buttons can't make (scripts, links, pictures, embedded pages, other styles) is removed, so a file from someone else can't run code in your notes. Damaged boxes or lines are left out, and you're told how many. Files over 5 MB can't be imported, because they wouldn't fit in browser storage.
- The preview inside VS Code may not be able to print or download files. Use a normal browser for these.

When browser storage is more than 80% full, the toolbar shows a warning like **⚠ Storage 85%** instead of "Saved", and the sidebar explains what to do: export the pages you want to keep, then delete pages you don't need. Browsers allow about 5 MB per address, so the percentage is an estimate.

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
| `css/pages.css` | The pages sidebar and the rename field |
| `css/canvas.css` | The canvas you pan and zoom |
| `css/textboxes.css` | Text boxes and their move and resize handles |
| `css/formatting.css` | Headings, lists, checklists and tables inside text boxes |
| `css/drawing.css` | Lines you draw, the pen tools in the toolbar, and the Draw mode cursors |
| `css/export.css` | The export and import buttons and the storage warning in the sidebar |
| `css/print.css` | What Export PDF prints: only the open page's notes, with the mode's background |
| `js/app.js` | Starts the app, connects the other files, handles autosave |
| `js/canvas.js` | Panning, zooming, and detecting clicks on empty space |
| `js/textboxes.js` | Creating, editing, moving, resizing and deleting text boxes, and swapping them when you open another page |
| `js/drawing.js` | Draw mode: the pen, the eraser, the pen tools, and swapping lines when you open another page |
| `js/history.js` | Undo and redo (Cmd+Z / Cmd+Shift+Z) for text boxes and drawing |
| `js/export.js` | Export PDF, Export JSON and Import JSON (the buttons at the bottom of the sidebar) |
| `js/import.js` | Checking an imported file and cleaning its text before it becomes a page |
| `js/storage.js` | All saving and loading |
| `js/pages.js` | The pages sidebar: opening, adding, renaming, reordering and deleting pages |
| `js/toolbar.js` | Formatting buttons, pop-up menus and keyboard shortcuts |
| `js/editing.js` | Small helpers shared by the formatting files |
| `js/colors.js` | Text colors and highlights |
| `js/lists.js` | Bullet lists, numbered lists and checklists |
| `js/tables.js` | Inserting and editing tables |
| `js/textsize.js` | The text size box |
| `js/theme.js` | The dark/light mode switch |
| `js/ai-chat.js` | The AI chat button in the bottom-right corner and its popup |
| `js/ai-context.js` | Turns the open page into plain text for the AI, with each box's label and position |
| `js/ai-actions.js` | Carries out the AI's changes (add, rewrite, move and delete boxes, new pages) as one undo step |
| `css/ai-chat.css` | Styles for the AI chat button and popup |
| `server.py` | Local server for the AI: serves the app on `127.0.0.1:5001` and passes questions to the AI |
| `ai.py` | Sends questions to OpenRouter, handles slow, rate-limited or broken replies, and checks the changes the AI asks for |
| `requirements.txt` | Python packages the server needs |
| `.env.example` | The settings `.env` needs (key and model names), without values |

## Common changes

- **Colors and fonts:** the variables in `css/themes.css`. Dark mode is `:root`, light mode is `:root[data-theme="light"]`.
- **Sidebar width:** `--sidebar-width` in `css/themes.css`. Its background is `--sidebar-bg` (one for each mode).
- **Longest page name:** `MAX_NAME_LENGTH` in `js/pages.js`.
- **Add a color:** add its name to `COLOR_NAMES` in `js/colors.js`, then add `--text-<name>`, `--highlight-<name>` and `--pen-<name>` to both modes in `css/themes.css`. Text, highlights and the pen all use the same list.
- **Pen colors:** the `--pen-...` variables in `css/themes.css`. `--pen-default` is the first color button.
- **Line thicknesses, eraser size, line smoothing:** `PEN_SIZES`, `DEFAULT_SIZE`, `ERASER_RADIUS`, `SMOOTHING` and `MIN_POINT_GAP` at the top of `js/drawing.js`.
- **How many changes you can undo:** `MAX_STEPS` at the top of `js/history.js`.
- **Jump back button:** `FIT_MARGIN` (space around your notes) and `FIT_MAX_ZOOM` at the top of `js/canvas.js`.
- **PDF paper width and margins:** `PAPER_WIDTH_MM` and `PRINT_MARGIN_MM` in `js/export.js`. If you change the margin, change `@page` in `css/print.css` to match.
- **Storage warning:** `STORAGE_WARNING_AT` in `js/app.js` (how full before it shows) and `STORAGE_LIMIT_CHARS` in `js/storage.js` (the estimated limit).
- **Imports:** `MAX_IMPORT_BYTES` (largest file), and `ALLOWED_TAGS` and `ALLOWED_STYLES` (what imported text may keep) in `js/import.js`.
- **Keyboard shortcuts:** `SHORTCUTS` in `js/toolbar.js`.
- **Largest table in the picker:** `MAX_TABLE_ROWS` and `MAX_TABLE_COLUMNS` in `js/tables.js`.
- **Smallest and largest text size:** `MIN_TEXT_SIZE` and `MAX_TEXT_SIZE` in `js/textsize.js`.
- **New box width, smallest box width:** `DEFAULT_WIDTH` and `MIN_WIDTH` at the top of `js/textboxes.js`.
- **AI changes:** `MAX_ACTIONS` (most changes per answer) and `MAX_ACTION_TEXT` in `ai.py`; `BOX_GAP` (space above a box put below everything) and `NEW_PAGE_BOX` (where a new page's text goes) at the top of `js/ai-actions.js`.
- **Zoom limits and zoom speed:** `MIN_ZOOM`, `MAX_ZOOM`, `ZOOM_STEP` and `WHEEL_ZOOM_SPEED` at the top of `js/canvas.js`.
- **How long to wait before saving:** `SAVE_DELAY_MS` in `js/app.js`.
- **Adding a new style file:** add a `<link>` for it in `index.html`. Files lower in the list win when two rules clash, and `css/themes.css` must stay first because the others use its colors.

## Where notes are saved

Notes are saved in the browser's localStorage, about half a second after each change, and right away when you switch pages:

- `freeform-notes:pages` is the list of pages in the sidebar, in your order.
- `freeform-notes:page:<id>` holds one page as JSON: its text boxes, the lines you drew, and where you were panned and zoomed to.
- `freeform-notes:last-page` remembers which page was open, so it opens again next time.

Notes saved before the sidebar existed show up in the list automatically.

Clearing your browser's site data deletes your notes. Use **Export JSON** to keep backups of the pages you care about.

To look at the saved data, open the browser's developer tools and go to Application → Local Storage (Chrome) or Storage → Local Storage (Firefox).

## Roadmap

1. ✅ Canvas and text boxes: dark background, pan and zoom, create/move/resize/delete boxes, autosave
2. ✅ Dark/light mode switch and formatting toolbar: bold, italic, underline, strikethrough, headings, lists, checklists, text color, highlight, tables
3. ✅ Pages sidebar: multiple note pages you can create, rename, reorder, delete and switch between
4. ✅ Drawing: Draw mode with a pen in several colors and thicknesses, and an eraser
5. ✅ Export and polish: PDF export, JSON export/import, undo/redo for text boxes, "jump back to my notes" button, storage warning

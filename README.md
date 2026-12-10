<h1 align="center">
  <img src="https://raw.githubusercontent.com/WoogaJJangka/cool-theme-kit/main/logo.png?sanitize=true" alt="logo" width="160">
  <br>
  Cool Theme Kit for VS Code
</h1>

<p align="center">
  The look of PyCharm and the other JetBrains IDEs (New UI, Islands themes) for VS Code:<br>
  file icons, color themes, product icons and fonts, each one optional, with your other themes mixed in.
</p>

![Cool Islands Dark with Cool Icons and Cool Islands Icons](docs/screenshots/cool-islands-dark.png)

- **Made for people coming from PyCharm or IntelliJ IDEA.** Every file and folder gets the icon PyCharm gives it with
  the Atom Material Icons plugin, and the colors and product icons are generated from the JetBrains sources, not drawn
  by hand.
- **One look for every icon.** Every icon is drawn as clear glass: the JetBrains shape in its own colors, a quarter
  transparent, with a little light on its top edges, all about the same size, so thousands of logos read as one set. The flat icons of the plugin, glossy ones, or every file icon on the same rounded tile are
  [one setting away](#icon-style).
- **Take only what you want.** Installing the extension changes nothing: choose the file icons, the colors, the product
  icons and the fonts one by one. A user of the file icons alone keeps their own colors and font.
- **Keep your other themes.** VS Code uses one theme of each kind; Cool Theme Kit mixes other installed themes into its
  own, by priority and with exceptions, on a page with a preview (no JSON to write).
- **Korean first.** The interface and settings are translated, Korean file names are matched in any Unicode form, and
  the fonts put D2Coding and the Korean system fonts behind JetBrains Mono, so Hangul stays aligned.

## Getting started

1. Install **Cool Theme Kit**. The **Get Started with Cool Theme Kit** walkthrough opens on the Welcome page (or run
   **Welcome: Open Walkthrough...**).
2. Click the parts you want. Each button applies one part only:

![The Get Started walkthrough of Cool Theme Kit](docs/screenshots/walkthrough.png)

Or start from a ready-made combination: **Choose a Theme Combination (with Preview)** (also the first step of the
walkthrough and a button of the [settings window](#settings-window)) lists eight of them, chosen in
[docs/THEME_COMBINATIONS.md](docs/THEME_COMBINATIONS.md):

| Group | Combinations |
|---|---|
| JetBrains look | JetBrains Dark, JetBrains Light, Material green (the `#79cb60` accent on the controls, tab lines and folders) |
| JetBrains frame, other syntax colors | One Dark Pro, Dracula, Catppuccin Mocha (with the Catppuccin folder icons) |
| Another frame, JetBrains syntax | GitHub Dark |
| File icons only | vscode-icons for the names Cool Icons has no icon for |

Each one is shown as you move to it (the themes of other extensions are mixed in once you choose it). A combination
that uses the themes of other extensions says so, and asks before installing them. It writes only its own settings to
your user settings; **Undo the Last Theme Combination** (or the Undo button of its notification) puts back the values
they had. Installing Cool Theme Kit applies no combination.

You can also select the themes with **Preferences: File Icon Theme**, **Preferences: Color Theme** and **Preferences:
Product Icon Theme**, and the fonts with the **Use the JetBrains Fonts** command. Everything is undone the same way:
select another theme, or run **Stop Using the JetBrains Fonts**.

> **Moving from `woogajjangka.cool-icon-vscode`?** That was the id of Cool Theme Kit from 1.0.0 to 1.3.0, and it is no longer
> on the Marketplace. Install this extension (`woogajjangka.cool-theme-kit`) and uninstall the old one: Cool Theme Kit
> offers to when it finds it. The settings did not change, so yours still apply.

| Cool Islands Light                                                    | Mix Themes page                                                   |
|-----------------------------------------------------------------------|-------------------------------------------------------------------|
| ![Cool Islands Light](docs/screenshots/cool-islands-light.png)        | ![The Mix Themes page](docs/screenshots/mix-icon-themes.png)      |

What VS Code itself cannot do (rounded floating panels, the interface font, colored product icons) is listed in
[Differences with the JetBrains plugin](#differences-with-the-jetbrains-plugin) and [Compatibility](#compatibility).

## Themes

| Kind          | Name in the VS Code picker              | Base                                               | Status                                                                               |
|---------------|-----------------------------------------|----------------------------------------------------|--------------------------------------------------------------------------------------|
| File icons    | **Cool Icons**                          | Atom Material Icons, as PyCharm chooses them, drawn in a [glass style](#icon-style) | Available, with other icon themes [mixed in](#mixing-icon-themes) |
| Color theme   | **Cool Islands Dark / Light**           | JetBrains Islands Dark / Light                     | [Available](#color-themes), with other color themes [mixed in](#mixing-color-themes) |
| Product icons | **Cool Islands Icons**                  | JetBrains New UI icons                             | [Available](#product-theme), with other product icon themes [mixed in](#mixing-product-icon-themes) |
| Product icons | **Cool Material Icons**                 | Material Design Icons, from the original extension | Available                                                                            |
| Fonts         | **Use the JetBrains Fonts** command     | JetBrains Mono, then Korean fallbacks              | [Available](#fonts-and-korean), when you choose them                                 |

Cool Theme Kit is an unofficial fork of [Atom Material Icons](https://github.com/AtomMaterialUI/a-file-icon-vscode), a port
of the [Atom File Icons](https://github.com/file-icons/atom) for VS Code, inspired by the
[Material Icon Theme](https://github.com/PKief/vscode-material-icon-theme) and
[Atom Material Icons for JetBrains](https://github.com/mallowigi/a-file-icon-idea).

## Color themes

**Cool Islands Dark** and **Cool Islands Light** are the Islands Dark and Islands Light themes of the JetBrains IDEs
with the New UI: the colors of the windows, tool windows, tabs, lists and popups, and the
editor color scheme with the colors PyCharm adds for Python, Markdown, YAML and shell scripts, and the colors of the
scheme for HTML and XML tags, regular expressions, properties files and JavaScript/TypeScript (regex literals, members
and the globals of the standard library). Other languages get the default colors of the scheme (keywords, strings,
functions…), which is also what the JetBrains IDEs fall back to.

The syntax colors are checked token by token against the IDE (`bun run check:colors`, with the grammars of a real VS
Code), and compared character by character with the rich text the IDEs copy (`bun run compare:ide`) or on screen:

| Languages | Compared with |
|---|---|
| JavaScript/TypeScript, HTML, XML, CSS, JSON, SQL | WebStorm, PyCharm |
| Python, YAML, TOML, Markdown, reStructuredText, shell, properties, Groovy, Java, `.env` | PyCharm, IntelliJ IDEA |
| Ruby, PHP | RubyMine, PhpStorm |
| JSONC, JSON Lines, XSL, Pug, Handlebars, `.gitignore` | the highlighters of the JetBrains IDEs (JSON, XML, ignore files; Pug and Handlebars from [intellij-plugins](https://github.com/JetBrains/intellij-plugins)) |
| C, C++, Go, Rust | CLion, GoLand, RustRover |
| C# | the Islands defaults (Rider draws C# with its own palette) |
| Lua, Swift, PowerShell, Dart, Julia, Clojure, Objective-C/C++, F#, VB.NET, HLSL, ShaderLab, CoffeeScript, LaTeX, BibTeX, Raku, batch files, Makefiles, log files | PyCharm, which draws them with the same TextMate grammars as VS Code |
| Perl, R | the TextMate colors of PyCharm (PyCharm itself opens `.pl` with another highlighter and `.r` as plain text) |

They are generated from the theme files of [JetBrains/intellij-community](https://github.com/JetBrains/intellij-community)
the way the IDE reads them (parent themes, named colors, `*` keys, parent schemes, inherited attributes), with a map of
which JetBrains color each VS Code color takes:

- Python looks like PyCharm: keywords, `self`, keyword arguments, builtins, `__dunder__` names, decorators and
  docstrings have their PyCharm colors, and constants, attributes and method calls keep the text color, as in PyCharm.
- With a language server (Pylance, TypeScript…), its semantic tokens get the same colors. With the TypeScript server
  built into VS Code they are checked too (`bun run check:semantic`): static fields, parameter properties, locals and
  the globals of the standard library get the colors of WebStorm, which the grammar alone cannot tell apart.
- Bracket pairs keep the text color: the JetBrains IDEs do not color them. Turn
  `editor.bracketPairColorization.enabled` off to remove the VS Code setting itself.
- VS Code cannot draw the rounded islands: the panels get the island color and the space between them the window color.

### Mixing color themes

VS Code uses a single color theme at a time. Other installed color themes can be mixed into Cool Islands, without
selecting them, for the workbench colors (`ui`) and the syntax colors (`syntax`) separately. Each one is a layer, given
by its id (the value of `workbench.colorTheme` when it is selected):

```json
{
  "a-file-icon-vscode.colorThemeLayers": [
    { "theme": "GitHub Dark", "ui": "off", "syntax": "override" },
    "Monokai"
  ]
}
```

- `fill` (a plain id is `fill` for both): only what Cool Islands has no color for (the colors of other extensions, the
  scopes it has no rule for);
- `override`: the workbench colors of the theme win; for the syntax, its token and semantic colors replace the ones of
  Cool Islands;
- `off`: not used.

A theme mixes into the Cool Islands theme of its own kind: a dark theme into Cool Islands Dark, a light one into Cool
Islands Light. `"applyTo": "dark" | "light" | "both"` changes that.

`colorThemeByKey` takes single colors from a theme, over every layer: a workbench color id or a glob of them, a TextMate
scope (`scope:`) or a semantic token selector (`semantic:`). A later key wins over an earlier one:

```json
{
  "a-file-icon-vscode.colorThemeByKey": {
    "terminal.ansi*": "Dark Modern",
    "scope:comment": "Monokai",
    "semantic:parameter": "GitHub Dark"
  }
}
```

From the strongest to the weakest: `colorThemeByKey` > `accentColor` > the `override` layers (the first listed wins) > Cool Islands > the
`fill` layers (the first listed wins). The theme files are read the way VS Code reads them (comments, `include`, token
colors in another file); TextMate `.tmTheme` files are not read.

### Accent color

`accentColor` replaces the blue of the JetBrains Islands themes (`#3871e1`) in Cool Islands Dark and Light, for example
to match the green accent of a Material Theme UI setup in PyCharm. Leave it empty for the Islands blue:

```json
{
  "a-file-icon-vscode.accentColor": "#79cb60"
}
```

It changes the focus ring, buttons, the progress bar, links, the badge on the activity bar, the active tab, and the
selection of lists, menus and the editor. The pale selection of the light theme and the dark navy of the dark one keep
their lightness, so they stay readable: only their hue (and the saturation, by the same ratio) follows the accent, and
the text on a button or badge turns black or white when the accent would make it hard to read. Colors that only happen
to be blue but mean something else (git decorations, the terminal's blue, the debugger's stack frame, find matches)
are not touched.

The accent wins over the `colorThemeLayers` and loses to `colorThemeByKey`. It works in the desktop app only (VS Code
for the Web has the built-in colors).

The **Choose the Accent Color (with Preview)** command lists named accents: the Islands blue and one accent per hue
from the Material themes (Green `#79cb60`, Teal, Cyan, Aqua, Blue, Violet, Purple, Magenta, Pink, Coral, Orange,
Yellow), a custom `#rrggbb`, and the way back to the Islands blue. Each accent is shown at once while you move through
the list (or type a color); Enter keeps it and Escape goes back. The Accent color page of the
[settings window](#settings-window) does the same with named swatches, a color picker and a `#rrggbb` field.
VS Code reads a color theme only when the window reloads, so the preview writes the colors that change, for the
moment, into the `"[Cool Islands Dark]"` and `"[Cool Islands Light]"` blocks of your `workbench.colorCustomizations`.
Escape takes them away; a chosen accent goes into the theme files and its colors leave the setting on the next start.
Your own values in those blocks are kept and put back.

`accentTargets` paints more parts with the accent (the Islands blue when there is none). Each one can be turned on
alone, here or with the checkboxes of the Accent color page of the settings window:

```json
{
  "a-file-icon-vscode.accentTargets": ["controls", "tabs", "folders"]
}
```

- `controls`: the scrollbars, checkbox borders, badges and the active options of the search fields.
- `tabs`: the line under the active tab, under the active panel title and beside the active activity bar item.
  VS Code has no setting for the thickness of these lines: only their color changes.
- `folders`: the folder icons of Cool Icons (instead of `folderColor`).

VS Code reads a color theme again only when the window reloads: when the mixed colors of the selected Cool Islands
theme change, a notification offers to reload the window. The **Mix Color Themes (with Preview)** command opens the
[settings window](#settings-window) on its page of the color themes.

## Fonts and Korean

Cool Theme Kit changes no font by itself. The **Use the JetBrains Fonts** command (also a button of the walkthrough)
writes the fonts of the JetBrains IDEs to your user settings, after asking before it replaces a font you set there;
**Stop Using the JetBrains Fonts** removes them again (only these lists, never a font of your own). When you select a
Cool Islands color theme and have no editor font of your own, a notification offers them, once.

| Setting                       | Written by **Use the JetBrains Fonts**                                                                            |
|-------------------------------|-------------------------------------------------------------------------------------------------------------------|
| `editor.fontFamily`           | `'JetBrains Mono', 'D2Coding', Consolas, Menlo, 'Droid Sans Mono', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans Mono CJK KR', 'Courier New', monospace` |
| `markdown.preview.fontFamily` | `Inter, -apple-system, BlinkMacSystemFont, 'Segoe WPC', 'Segoe UI', system-ui, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', Ubuntu, 'Droid Sans', sans-serif` |

- VS Code draws each character with the first font of the list that has it: the Korean fonts after JetBrains Mono and
  Inter draw the Hangul they do not have. D2Coding comes first among them because its Hangul is exactly two columns
  wide, so Korean text stays aligned.
- The terminal, the debug console, the inlay hints and the code lens use the editor font, as VS Code does by default.
- An extension cannot install fonts: when the editor uses these fonts and JetBrains Mono is missing (and D2Coding, with
  a Korean interface), a notification links to their download pages, once (`a-file-icon-vscode.showFontMessage` turns
  it and the offer off).
- An extension cannot change the font of the VS Code interface (menus, side bar, tabs) either: it stays the font of the
  system, with Malgun Gothic or Apple SD Gothic Neo for Korean.

Korean is checked in every part: the interface and the settings are translated (a test keeps the translation complete),
Korean file and folder names in your associations match in any Unicode form (macOS gives decomposed names), and the
settings window breaks Korean lines between words and finds Korean words in any Unicode form.

## File icon features

- Replaces **file icons** with their relevant logo icons
    - According to their extension (`.java`, `.php`, `.ruby`...)
    - According to the framework (Android, NPM, RSpec...)
    - According to the program used in conjonction (Babel, Docker, CircleCI...)
    - According to the parent directory (`.github/*`, `.vscode/*`...)
    - And others...
- Replaces **folder icons**:
    - From common patterns: `src`, `main`, `app`, `img`, `docs`...
    - From specific use cases: `node_modules`, `.vscode`, `.git.`..
- **Marks the files with a role** over the icon of their language: `main.py`, `__init__.py`, `conftest.py`,
  `settings.py`...
- Mixes in **other installed icon themes** for the names you choose, or for the names it has no icon for.

## Associations

The icons follow what PyCharm shows with the [Atom Material Icons plugin for JetBrains IDEs](https://github.com/AtomMaterialUI/a-file-icon-idea):
for every file and folder name the JetBrains plugin knows and VS Code can express (a file name, an extension, a folder
name), the theme uses the icon the JetBrains plugin picks. Names the JetBrains plugin does not know keep the icons of
this extension. On top of that, the theme marks the [names with a role](#names-with-a-role) and gives an icon to
[common names](#common-names) the plugin has none for.

You can find a list of all the available associations in the following links:

- [File Associations](https://material-theme.com/docs/reference/associations/)
- [Folder Associations](https://material-theme.com/docs/reference/folder-associations/)
- Language Associations: [`src/icons/languageIcons.ts`](./src/icons/languageIcons.ts) (VS Code language ids, used when no file
  name or extension matches)

### Names with a role

Some file names say what a file is in its project, whatever its language: `main.py` is where the program starts,
`__init__.py` makes its folder a package. In the JetBrains IDEs all of them show the icon of their language and
nothing else. Here such a file keeps the icon of its language and gets a small mark over its corner, the way the
JetBrains IDEs mark a runnable class or a test class:

| Mark | Role | Names |
|---|---|---|
| green, a triangle | where the program starts | `main.py`, `__main__.py`, `app.py`, `manage.py`, `main.go`, `main.rs`, `main.c`, `main.cpp`, `Main.java`, `Program.cs`, `main.kt`, `main.dart`, `main.swift`, `main.tsx`, `main.tf`, `run.sh`… |
| blue, a dot | what makes a folder a package or a module | `__init__.py`, `mod.rs`, `lib.rs`, `package-info.java`, `module-info.java`, `init.lua`, `doc.go` |
| teal, a check | tests, and what they share | `conftest.py`, `test.py`, `tests.py`, `test.go`, `tests.rs`, `test.cpp`, `test.sh`… |
| gray, a gear | settings and constants | `settings.py`, `config.py`, `setup.py`, `constants.py`, `config.ts`, `constants.ts`, `config.go`, `Config.java`, `Settings.cs`… |

The full list is [`src/icons/roles.ts`](./src/icons/roles.ts). A name that has an icon of its own keeps it (`main.js`
is the Node.js icon, `test.kt` the icon of a Kotlin test), and so does a name you gave an icon to in
[`filesAssociations`](#file-associations). An icon theme of VS Code knows exact names only: there is no pattern for
`test_*.py` or `*_test.go`. The marks are drawn in both [icon styles](#icon-style). To get the icon of the language
alone, as in the JetBrains IDEs:

```json
{
  "a-file-icon-vscode.roleMarks": false
}
```

### Common names

Common names the JetBrains plugin has no icon of their own for showed the plain folder, or the icon of their extension.
They have an icon:

- **Folders** ([`src/icons/folders/common.ts`](./src/icons/folders/common.ts)): `datasets`, `raw`, `processed`,
  `results`, `plots`, `experiments`, `checkpoints`, `workers`, `sockets`, `crawlers`, `llm`, `homework`,
  `lectures`, `slides`, `wiki`, `guides`, `sandbox`, `legacy`, `third_party`, `ctf`, `leetcode`, `sprites`,
  `levels`, `.claude`, `cpp`, `csharp`, `.mypy_cache`, `.ruff_cache`… Eight folder icons are new, each made of the
  folder and of a file icon the plugin already draws: C, C++, C#, Swift, Claude, lab, study and slides.
- **Files** ([`src/icons/files/common.ts`](./src/icons/files/common.ts)): `.env.local`, `.env.example` and the other
  kinds of `.env` file, `requirements-dev.txt`, `environment.yml`, `docker-compose.override.yml`, `Dockerfile.dev`,
  `id_rsa`, `known_hosts`, `secrets.json`, `.mcp.json`, `notes.md`, `NOTICE`…

A few everyday names keep **another icon than the one of the JetBrains plugin**, on purpose
([`src/icons/exceptions.ts`](./src/icons/exceptions.ts)): the plugin gives them the icon of one tool that uses the
name, and in most projects the name means the everyday thing.

| Name | In the JetBrains plugin | Here |
|---|---|---|
| `state`, `store` folders | Redux | storage |
| `charts` folder | Helm | charts |
| `schemas` folder | GraphQL | models |
| `data` folder | dump | database |
| `output`, `outputs` folders | excluded folder | build output, like `out` and `dist` |
| `tutorials` folder | home | docs |
| `config.yaml`, `config.yml` | GitHub Actions | YAML |
| `config.toml` | Hugo | TOML |
| `id_rsa.pub` and the other public SSH keys | Microsoft Publisher | key |

Your own [associations](#custom-associations) win over all of these.

## Icon style

Cool Icons draws every icon in one style, **glass** by default:

| Glass (default) | Glossy | Tile | Flat |
|---|---|---|---|
| ![The explorer with the glass icons](docs/screenshots/icon-style-glass.png) | ![The explorer with the glossy icons](docs/screenshots/icon-style-glossy.png) | ![The explorer with the tiled icons](docs/screenshots/icon-style-tile.png) | ![The explorer with the flat icons](docs/screenshots/icon-style-flat.png) |

- **Glass** draws every icon as clear glass: the icon of the JetBrains icon plugin, in its own shape and colors, a
  quarter transparent, with a little light on its top edges and its top. No tile, no border. The
  icons all get about the same size: in the plugin some fill their 16 pixels to the edges and others half of it.
  Folders keep the folder shape of the plugin and their badge, as glass too.
- **Glossy** draws the same icons opaque, lighter at the top and darker at the bottom of each icon, with a highlight
  along its top edges.
- **Tile** puts every file icon on the same rounded tile in the color of the icon, with its shape as a glyph on it, and
  makes every folder the same rounded folder in its own color, with its badge as a glyph on the front (an expanded
  folder shows the sheet it holds). For a file type the JetBrains IDEs have their own New UI icon for (about fifty:
  JSON, YAML, XML, HTML, CSS, JavaScript, TypeScript, Java, C, C#, SQL, Markdown, shell scripts, text, images,
  archives, fonts…), the glyph is that icon and the tile takes its color. A logo that is a badge with its glyph cut out
  (the square of Photoshop, the hexagon of Node.js) becomes the tile itself, and a dark logo (GitHub, Vercel, Deno)
  shows on a dark theme: the tile carries it. This was the glass style of the earlier versions.
- **Flat** draws the icons as the JetBrains icon plugin does, each logo with its own shape and size.

Only what survives at the 16 pixels of the explorer is drawn: no blur and no refraction, only a transparency, a
gradient and a highlight. Which icon a name gets does not change: the [associations](#associations) are the
same in every style, and so are the settings below (folder color, opacity, saturation, monochrome, icon packs). The
marks of the [names with a role](#names-with-a-role) go over the corner of the icon in every style. The file icons of
the other themes [mixed in](#mixing-icon-themes) and your [custom SVG icons](#custom-svg-icons) are drawn in the style
too; the folder icons of other themes and your custom folder icons are whole drawings, kept as they are.

To get the tiles back:

```json
{
  "a-file-icon-vscode.iconStyle": "tile"
}
```

`"glossy"` and `"flat"` the same way.

## File Icons

The icons as the JetBrains icon plugin draws them (`"iconStyle": "flat"`):

![File Icons](https://raw.githubusercontent.com/mallowigi/iconGenerator/master/assets/files.png)

## Folder Icons

![Folder Icons](https://raw.githubusercontent.com/mallowigi/iconGenerator/master/assets/folders.png)


---- 

## Usage

Every part of the kit has commands: type `Cool Theme Kit` in the command palette to see them. The settings of the
icons below come from the original Atom Material Icons (itself based on
[Material Icon Theme](https://github.com/PKief/vscode-material-icon-theme)), and each one has a command with a picker.

![The commands of Cool Theme Kit in the command palette](docs/screenshots/command-palette.png)

----

## Settings

You can customize many aspects of the extension, either via the VSCode settings or by invoking the commands via the
command palette.

When setting the option via the _Preferences_, they will affect **all projects**, whereas the commands only
affect the **current workspace**.

---

### Icon Packs

While this extension contains a lot of icons, there are some icons that overlap with each other. For example, _Angular_,
and _NestJS_ use similar icon filename patterns. If you are working with an angular project you wouldn't want to see
NestJS icons and vice-versa.

This command will allow you to decide which pack(s) to enable for the current workspace.

By default the packs of the JetBrains plugin are enabled (Angular 2, Nest, Next, NgRx, Rails, Recoil, Redux, Tests), plus
`pycharm`. AngularJS (`angular`) is disabled, as in the JetBrains plugin.

As in the JetBrains plugin, two packs do not belong to a framework:

- **tests** (enabled by default): `*.test.ts`, `*.spec.py`... use the test icon of their language.
- **css** (disabled by default): `.css` files use the alternative CSS icon. It is enabled in the JetBrains plugin, but
  its icon loses against the regular CSS icon there, so PyCharm shows the regular one.
- **pycharm** (enabled by default): Python files look like in PyCharm. Every `.py`, `.pyi` and `.pyw` file, whatever its
  name (`manage.py`, `__init__.py`, `test_app.py`...), uses the two-tone Python icon of PyCharm instead of the Atom icons.

![The icon pack picker](docs/screenshots/icon-packs.png)

> **Note**: Since you can enable multiple packs, there is still a way to enable both overlapping icon packs. It's
> recommended to not do as such as it would return unexpected results.

---

### Arrow Styles

You can customize the look of the arrows in the tree view using the command palette:

![The arrow style picker](docs/screenshots/arrow-styles.png)

or via user settings:

```json
{
  "a-file-icon-vscode.arrowTheme": "material"
}
```

The available options are:

- `material`: Material Design arrows (chevrons)
- `triangle`: Triangle arrows
- `plusMinus`: Plus and minus signs
- `arrow`: Simple Arrows
- `none`: No arrows

> Note: This setting affects not only arrows from the tree view, but also arrows that you can find in many other places,
> such as the collapsible sections, code folding, etc.

> Another note: Arrows in the tree view work differently than arrows in the other places, as they are currently rotated
> from
> the "down arrow". As a result, some styles will display "weird results", such as the "Plus-Minus" style, that only
> displays the minus sign, but rotated. This could be solved via custom CSS in the future.

---

### Custom Folder Color

You can customize the color of the default folder icon using the command palette:

![The folder color picker](docs/screenshots/folder-color.png)

or via user settings:

```json
{
  "a-file-icon-vscode.folderColor": "#ef5350"
}

```

----

### Folder Theme

You can change the style of the folder icons using the command palette:

![The folder theme picker](docs/screenshots/folder-theme.png)

or via user settings:

```json
{
  "a-file-icon-vscode.folderTheme": "specific"
}
```

The available options are:

- `specific`: Replace specific folders, such as `src`, `main`, `app`, `img`, `docs`, etc.
- `classic`: Replace all folders with the default folder icon
- `none`: No folder icons

----

#### Custom icons' opacity

You can customize the opacity of the icons, between totally opaque to completely gone.

You can either choose a predefined opacity or enter your own opacity via the command palette:

![The opacity picker](docs/screenshots/opacity.png)

or via user settings:

```json
{
  "a-file-icon-vscode.opacity": 0.5
}
```

---

## Custom icons' saturation

You can customize the saturation of the icons. The less saturated they are, the more grayscale they will appear.

You can either choose a predefined saturation or enter your own saturation via the command palette:

![The saturation picker](docs/screenshots/saturation.png)

or via user settings:

```json
{
  "a-file-icon-vscode.saturation": 0.5
}
```

## Monochrome icons

Display every file and folder icon in shades of a single color, like the _Monochrome icons_ option of the JetBrains
plugin. Use the **Toggle Monochrome Icons** and **Change Monochrome Color** commands, or the settings:

```json
{
  "a-file-icon-vscode.monochrome": true,
  "a-file-icon-vscode.monochromeColor": "#90a4ae"
}
```

## Hide file icons

Remove the file icons and keep the folder icons (`"a-file-icon-vscode.folderTheme": "none"` does the opposite):

```json
{
  "a-file-icon-vscode.hideFileIcons": true
}
```

## Mixing icon themes

VS Code uses a single file icon theme at a time. This theme follows the JetBrains plugin, which focuses on the languages
of the JetBrains IDEs: the files and folders it does not know get the default icon. Other installed icon themes can be
mixed in, without selecting them as the icon theme. Each one is a layer, given by its id (the value of
`workbench.iconTheme` when it is selected):

```json
{
  "a-file-icon-vscode.iconThemeLayers": [
    "material-icon-theme",
    { "theme": "vscode-icons", "files": "override", "folders": "off" }
  ]
}
```

A layer mixes in one of three ways, for files and for folders separately (a plain id is `fill` for both):

- `fill`: only for the names left with the default file or folder icon;
- `override`: its icon wins for every name it gives an icon to, and its default file or folder icon too;
- `off`: not used.

From the strongest to the weakest:

1. `iconThemeByName` (below);
2. the `override` layers, the first listed wins. Your own `filesAssociations`, `languagesAssociations` and
   `foldersAssociations` keep their icon;
3. this theme;
4. the `fill` layers, the first listed wins.

The default is `["material-icon-theme"]`: install the
[Material Icon Theme](https://marketplace.visualstudio.com/items?itemName=PKief.material-icon-theme) and its icons fill
the gaps. An empty list uses this theme only.

### With the original Atom Material Icons

The original [Atom Material Icons](https://marketplace.visualstudio.com/items?itemName=AtomMaterial.a-file-icon-vscode)
has the theme id `a-file-icon-vscode`, the earlier id of Cool Icons, which still selects it. With both extensions
installed, VS Code shows the original for that id. Select Cool Icons by its own id, `cool-theme-kit-icons` (the **Cool Icons**
entry of the file icon theme picker that is not marked "for earlier settings"). The original is then a layer like any
other, by its id. To show its icons first and Cool Icons for the names it does not know:

```json
{
  "workbench.iconTheme": "cool-theme-kit-icons",
  "a-file-icon-vscode.iconThemeLayers": [
    { "theme": "a-file-icon-vscode", "files": "override", "folders": "override" },
    "material-icon-theme"
  ]
}
```

The same goes for the product icons: the original's product icon theme has the earlier id of Cool Material Icons,
`a-file-icon-vscode-product-icon-theme`, and Cool Material Icons has its own, `cool-material-product-icons` (see
[Product Theme](#product-theme)).

The two extensions also read the same `a-file-icon-vscode.*` settings. Cool Theme Kit uses its own defaults for the ones
you leave unset (the original has other default icon packs). Seven commands have the same ids in both (Change Arrow
Theme, Change Folder Color, Change Folder Theme, Change Opacity, Change Saturation, Toggle Icon Packs, Restore Default
Config): VS Code runs the ones of the original, which change the same settings.

### One name from another theme

`iconThemeByName` gives a file name, an extension (`*.ext`) or a folder name (ending with `/`) the icon another installed
theme shows for it, or that theme's default icon when it has none. It wins over everything else:

```json
{
  "a-file-icon-vscode.iconThemeByName": {
    "*.svelte": "material-icon-theme",
    "package.json": "vscode-icons",
    "src/": "material-icon-theme"
  }
}
```

Like `*.ext` in `filesAssociations`, an extension does not replace the icon of the specific file names this theme knows
with that extension.

The id of Cool Icons itself, `cool-theme-kit-icons`, gives a name back the icon of this theme, as it is before the layers.
With another theme as an `override` layer, it keeps the icons of Cool Icons you prefer for some names:

```json
{
  "a-file-icon-vscode.iconThemeLayers": [{ "theme": "a-file-icon-vscode", "files": "override", "folders": "override" }],
  "a-file-icon-vscode.iconThemeByName": {
    "code_of_conduct.md": "cool-theme-kit-icons",
    "*.py": "cool-theme-kit-icons"
  }
}
```

An `override` layer gives a name the icon that theme alone shows for it, found by its extension too: there,
`code_of_conduct.md` gets the Markdown icon of the original Atom Material Icons instead of the specific one of Cool Icons.

The icons of the other themes get the opacity, saturation and monochrome filters of this theme, and are updated when
those themes or their settings change. Folders only come from other themes with the `specific` folder theme, and files
not at all with `hideFileIcons`.

Themes made of font glyphs, like the built-in Seti theme (`vs-seti`), can be mixed in too: their glyphs come with their
font, and their colors get the saturation and monochrome filters. The opacity does not apply to them, since VS Code
takes no transparency in the color of a glyph. PNG icons are skipped.

Themes drawn with the color of the text (`usesCurrentColor`, like the built-in VS Code Modern theme) get the text color
of the default dark themes (`#cccccc`), and of the default light themes (`#3b3b3b`) in light color themes: VS Code only
paints the icons of the selected theme with the text color.

### Settings window

**Cool Theme Kit: Open Settings** opens a window with the settings of the kit, without writing json: the pages are
listed on the left (a list at the top in a narrow window), and the search field above them finds a page by its title,
the titles of its sections and a few keywords, in English and Korean.

- **Overview**: whether each part of the kit is in use (Cool Icons, Cool Islands, Cool Islands Icons, the JetBrains
  fonts), a button to use the ones that are not, a link to the page that customizes each, and the theme combinations.
- **General**: the notifications of the extension, the theme combinations and their undo, **Copy Diagnostics** and
  **Restore Default Configuration** (asked first).
- **Colors**: the accent color, and the mixer of the color themes.
- **Icons**: the look of the file icons, and the mixers of the file icons and of the product icons.

The **File icons** page changes the style (glass, glossy, tile, flat, each card showing a few icons in it), the role
marks, the folder icons and their color, and the opacity, saturation and monochrome effects. The changes are kept as a
draft, with the icons of a few names now and after applying them on the right, and **Apply** writes them together: the
icons are drawn again once, not for each change.

The **Icons by name** page edits `filesAssociations`, `foldersAssociations` and `languagesAssociations`: type a file
name (or `*.ext`), a folder name or a language id, search the bundled icons by name (each drawn as it looks with your
settings) or pick an svg file of your own, and add it. Each name is listed with its icon, with **Change** and
**Remove**, and a name whose icon is not there (a typo, a moved svg file) is marked as not used.

The mixers edit the layer settings with a preview. **Mix Themes (with Preview)** opens the window on the file icons,
**Mix Color Themes (with Preview)** on the color themes.

| Colors                                                                   | Product icons                                                                    |
|--------------------------------------------------------------------------|----------------------------------------------------------------------------------|
| ![The Colors tab](docs/screenshots/mix-color-themes.png)                 | ![The Product icons tab](docs/screenshots/mix-product-icon-themes.png)           |

- **File icons**: add, order and remove the layers and choose their mode for files and folders, and give single names their
  own theme. Its preview lists sample names (the default ones, the files and folders at the top of the workspace, or
  your own) with the icon of the result and the icon of each installed theme. Click the icon of a theme to use it for
  that name (`iconThemeByName`), click it again to stop.
- **Color themes**: add, order and remove the color layers, choose their mode for
  the workbench and the syntax and the Cool Islands theme they mix into, and give single keys their own theme. Its
  preview shows workbench colors and a line of Python with Korean text in the result, in Cool Islands alone and in each
  theme mixed in.
- **Product icons**: add, order and remove the product icon layers and give single icons their own theme, with a
  preview of common workbench icons in the result, in Cool Islands Icons alone and in each theme mixed in.

----

## Product Theme

Two product icon themes replace the icons of the VS Code interface (**Preferences: Product Icon Theme**):

- **Cool Islands Icons**: the icons of the JetBrains New UI, as PyCharm shows them: the tool window buttons (Project,
  Find, Commit, Debug, Plugins…), the arrows of the trees, the editor and panel actions, find options, problems,
  run and debug, source control, and the symbols of the outline. The icons VS Code has no New UI equivalent for keep
  the VS Code icon. The font is built from the New UI SVGs of
  [JetBrains/intellij-community](https://github.com/JetBrains/intellij-community) (`bun run build:product-icons`): each
  icon is turned into a one-color glyph, as VS Code draws product icons with the color of the theme.
- **Cool Material Icons** (`cool-material-product-icons`): the Material Design Icons of the original extension. Its
  arrows follow the [arrow style](#arrow-styles) setting. Its earlier id, `a-file-icon-vscode-product-icon-theme` (the
  entry marked "for earlier settings" in the picker), is also the id of the product icon theme of the original
  [Atom Material Icons](#with-the-original-atom-material-icons): with both extensions installed, VS Code shows the
  original for it, so select Cool Material Icons by its own id.

### Mixing product icon themes

Other installed product icon themes can be mixed into Cool Islands Icons, given by their id (the value of
`workbench.productIconTheme`), Cool Material Icons included (`cool-material-product-icons`):

```json
{
  "a-file-icon-vscode.productIconThemeLayers": [
    "cool-material-product-icons",
    { "theme": "fluent-icons", "mode": "override" }
  ],
  "a-file-icon-vscode.productIconByName": {
    "debug-*": "fluent-icons"
  }
}
```

A layer is `fill` (a plain id: only the icons Cool Islands Icons has none for), `override` (every icon the theme has) or
`off`. `productIconByName` gives icon ids, or globs of them, the icon of a theme. From the strongest to the weakest:
`productIconByName` > the `override` layers (the first listed wins) > Cool Islands Icons > the `fill` layers (the first
listed wins). The fonts of the other themes are copied into this extension's folder. When Cool Islands Icons is the
selected product icon theme and its icons change, a notification offers to reload the window. The page of the product
icons of the [settings window](#settings-window) edits both settings with a preview.

As a layer, `a-file-icon-vscode-product-icon-theme` is the product icon theme of the original Atom Material Icons when
it is installed, the way VS Code reads that id, and Cool Material Icons otherwise (the settings written before Cool
Material Icons had its own id keep working).

![Cool Islands Icons and Cool Material Icons in the product icon theme picker](docs/screenshots/product-icon-theme.png)

------

## Custom associations

You can customize the icon associations directly in the user settings. The value is the name of one of the bundled
icons (the file name without `.svg` in `iconGenerator/assets/icons/files` or `.../folders`).

### File associations

With the `*.[extension]` pattern you can define custom file icon associations. For example you could define an icon
for `*.sample` and every file that ends with `.sample` will have the defined icon. However, not all files with the same
file extension always have the same icon. For some specific file names there is a special icon. In order to overwrite
all the specific file icons as well, two asterisks must be set instead of one, i.e. `**.[extension]`.

If there's no leading `*` it will be automatically configured as filename and not as file extension.

```json
{
  "a-file-icon-vscode.filesAssociations": {
    "*.ts": "typescript",
    "**.json": "json",
    "fileName.ts": "angular"
  }
}
```

#### Custom SVG icons

Instead of a bundled icon name, the value can be the path of your own SVG file. Use an absolute path, or a path starting
with `~` for your home directory:

```json
{
  "a-file-icon-vscode.filesAssociations": {
    "*.foo": "~/icons/foo.svg",
    "fileName.ts": "C:/icons/sample.svg"
  },
  "a-file-icon-vscode.foldersAssociations": {
    "recipes": "~/icons/recipes.svg"
  }
}
```

The file is copied into the extension when the theme is regenerated, with the same opacity, saturation and monochrome
filters as the bundled icons. For a folder, a `recipes-open.svg` (or `recipes_open.svg`) next to it is used for the
expanded state, otherwise the same icon is used. A path that does not exist is ignored.

_Note: the icon is copied when the settings change. After editing the SVG file itself, change any setting (or remove and
add the association again) to pick up the new version._

### Folder associations

The following configuration can customize the folder icons. It is also possible to overwrite existing associations and
create nice combinations. For example you could change the folder theme to "classic" and define icons only for the
folder names you like.

```json
{
  "a-file-icon-vscode.foldersAssociations": {
    "customFolderName": "src",
    "sample": "dist"
  }
}
```

#### Custom SVG folder icons

See [Custom SVG icons](#custom-svg-icons): the same paths work in `foldersAssociations`.

### Language associations

With the following configuration you can customize the language icons. It is also possible to overwrite existing
associations.

```json
{
  "a-file-icon-vscode.languagesAssociations": {
    "languageId": "iconName",
    "json": "json",
    "mylang": "~/icons/mylang.svg"
  }
}
```

The key is a [language identifier](https://code.visualstudio.com/docs/languages/identifiers) (case-sensitive). VS Code
uses it only for files whose name and extension have no icon. The value is a bundled icon name or the path of a custom
SVG file, as for the [file associations](#custom-svg-icons).

## Commands

Here's a list of the available commands:

| Command                           | Description                                                                        |
|-----------------------------------|------------------------------------------------------------------------------------|
| **Arrows Style**                  | Change the style of the arrows in the project tree.                                |
| **Change Folder Color**           | Change the color of the folder icons.                                              |
| **Change Folder Theme**           | Change the design of the folder icons.                                             |
| **Change Monochrome Color**       | Pick the color of the monochrome icons (and enable them).                          |
| **Change Opacity**                | Change the opacity of the icons.                                                   |
| **Change Saturation**             | Change the saturation value of the icons.                                          |
| **Choose the Accent Color (with Preview)** | Pick a named accent or a `#rrggbb` for Cool Islands, shown at once. See [Accent color](#accent-color). |
| **Choose a Theme Combination (with Preview)** / **Undo the Last Theme Combination** | Apply a ready-made combination of themes and settings, or put the settings back. See [Getting started](#getting-started). |
| **Icon Packs**                    | Select icon packs that enable additional icons (e.g. for Angular, React, Ngrx...). |
| **Open Settings**                 | The settings window of the kit. See [Settings window](#settings-window).          |
| **Mix Themes (with Preview)**      | The settings window, on the mixer of the file icons.                              |
| **Mix Color Themes (with Preview)** | The settings window, on the mixer of the color themes.                           |
| **Use the JetBrains Fonts** / **Stop Using the JetBrains Fonts** | Write the JetBrains font lists to your user settings, or remove them. |
| **Copy Diagnostics (for a Bug Report)** | Copy what a bug report needs, to paste into an issue. See [Reporting a problem](#reporting-a-problem). |
| **Restore Default Configuration** | Reset the default configurations of the icon theme.                                |
| **Toggle Monochrome Icons**       | Switch between colored and monochrome icons.                                       |

## Differences with the JetBrains plugin

Cool Icons gives every name the icon the JetBrains plugin gives it, and draws it in its own [glass style](#icon-style)
by default. `"a-file-icon-vscode.iconStyle": "flat"` draws the icons as the plugin does, `"glossy"` the same icons
opaque and shaded, and `"tile"` as glyphs on tiles. Three things differ on
purpose, all described in [Associations](#associations): the marks of the [names with a role](#names-with-a-role)
(`"a-file-icon-vscode.roleMarks": false` removes them), the icons of [common names](#common-names) the plugin has
none for, and a few everyday names that keep another icon than the one of the plugin.

Some options of the JetBrains plugin cannot be built with the VS Code icon theme API:

- **Hollow folders** (folders that contain open files): an icon theme does not know which files are open.
- **Accent color**: it colors UI icons, and VS Code product icons are a font that takes the color of the theme.
- **Icon size and row height**, **PSI icons** (icons based on the file content), and icons of the whole IDE UI.
- Associations based on the parent folder (`tests/*.ts`): VS Code matches only file names and extensions.
- **Interface font** (Inter in the JetBrains IDEs): VS Code has no setting for it. Cool Theme Kit gives the editor and
  Markdown preview fonts only.
- **Rounded, floating panels** of the Islands themes: a color theme gives colors only. The panels get the island color
  and the space between them the window color. Extensions that inject CSS into VS Code can round them, but they change
  the installation of VS Code (which then reports itself as corrupted), so Cool Theme Kit does not do it.
- **Colored product icons**: VS Code draws product icons with a font, in one color that the color theme gives.

## Compatibility

| Where                                   | What works                                                                                   |
|-----------------------------------------|----------------------------------------------------------------------------------------------|
| VS Code desktop 1.95 or later           | Everything. Checked on 1.95.0 and 1.147.0 (activation, settings window, regenerated themes). |
| VS Code for the Web (vscode.dev)        | The themes as they are built: Cool Icons, Cool Islands Dark/Light, the product icons. The settings that change them (icon settings, accent color, mixed themes) are not applied: the extension cannot write its theme files there. |
| A read-only install (system-wide install, read-only folder) | The same as the web: the default themes work. A notice says once (per version) that the settings are not applied, instead of an error at every change. |
| An untrusted folder (Restricted Mode)   | Everything, except the `filesAssociations`, `foldersAssociations` and `languagesAssociations` of the folder's settings, which may point to SVG files: only those of your user settings apply until you trust the folder. |
| Several VS Code profiles                | Everything, with the same theme settings in every profile. With other values, the profiles overwrite each other's theme: see [VS Code profiles](#vs-code-profiles). |
| Next to the original Atom Material Icons | Everything, with Cool Icons selected by its own id `cool-theme-kit-icons` and Cool Material Icons by `cool-material-product-icons`: the earlier ids `a-file-icon-vscode` and `a-file-icon-vscode-product-icon-theme` show the original. The original can be mixed in as a layer by those ids: see [With the original Atom Material Icons](#with-the-original-atom-material-icons) and [Mixing product icon themes](#mixing-product-icon-themes). |

### VS Code profiles

All your [VS Code profiles](https://code.visualstudio.com/docs/configure/profiles) use one copy of the extension, and
so one set of the theme files it generates from its settings. The settings themselves are per profile. When two
profiles have other values (an accent color set in one profile only, another `iconThemeLayers`), each window
generates the theme again for its own profile when it starts, over the theme of the other profile: the icons and
colors switch, and VS Code asks to reload the window.

When a window overwrites the theme of another profile, Cool Theme Kit says so once (per profile and per set of
settings), names the settings, and logs it each time in its output channel. **Use This Profile's Settings in All
Profiles** adds the theme settings to `workbench.settings.applyToAllProfiles` and writes the values of the current
profile there: VS Code then keeps one value of each, in the settings of the Default profile, for every profile. Your
other settings stay per profile. To do it by hand, add this to the user settings of the Default profile:

```jsonc
"workbench.settings.applyToAllProfiles": [
  "a-file-icon-vscode.activeIconPacks",
  "a-file-icon-vscode.filesAssociations",
  "a-file-icon-vscode.folderColor",
  "a-file-icon-vscode.folderTheme",
  "a-file-icon-vscode.foldersAssociations",
  "a-file-icon-vscode.hideFileIcons",
  "a-file-icon-vscode.iconStyle",
  "a-file-icon-vscode.iconThemeByName",
  "a-file-icon-vscode.iconThemeLayers",
  "a-file-icon-vscode.languagesAssociations",
  "a-file-icon-vscode.monochrome",
  "a-file-icon-vscode.monochromeColor",
  "a-file-icon-vscode.opacity",
  "a-file-icon-vscode.roleMarks",
  "a-file-icon-vscode.saturation",
  "a-file-icon-vscode.accentColor",
  "a-file-icon-vscode.accentTargets",
  "a-file-icon-vscode.arrowTheme",
  "a-file-icon-vscode.colorThemeByKey",
  "a-file-icon-vscode.colorThemeLayers",
  "a-file-icon-vscode.productIconByName",
  "a-file-icon-vscode.productIconThemeLayers"
]
```

The values a workspace sets (`.vscode/settings.json`) are not part of it: they depend on the folder, not on the profile.

## Reporting a problem

[Open an issue](https://github.com/WoogaJJangka/cool-theme-kit/issues/new/choose), in English or Korean:

- **Bug report**: run **Cool Theme Kit: Copy Diagnostics (for a Bug Report)** and paste what it copies. It lists the
  versions of the extension, VS Code and the OS, the selected themes, the editor font, the other theme extensions
  installed, and the settings of Cool Theme Kit you changed. It sends nothing itself, and it writes your home folder
  `~`, but read it before you post it: the settings can contain file and folder names.
- **Looks different from PyCharm**: an icon, a color or a product icon that is not what the JetBrains IDE shows.
  Screenshots of both side by side are the fastest way to a fix.
- A security problem goes to [private vulnerability reporting](SECURITY.md), not to an issue.

----

## Credits

This is an unofficial fork of [AtomMaterialUI/a-file-icon-vscode](https://github.com/AtomMaterialUI/a-file-icon-vscode),
not affiliated with or endorsed by its authors or JetBrains. Product names and logos shown in the icons belong to their
owners. All licenses and sources are listed in [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).

- The PyCharm Python icon comes from [JetBrains/intellij-community](https://github.com/JetBrains/intellij-community)
  (Apache License 2.0, copy in [assets/icons/LICENSE-APACHE-2.0.txt](./assets/icons/LICENSE-APACHE-2.0.txt)),
  see [assets/icons/NOTICE.md](./assets/icons/NOTICE.md)
- The Cool Islands color themes and the Cool Islands Icons product icons are made from the themes, color schemes and
  New UI icons of [JetBrains/intellij-community](https://github.com/JetBrains/intellij-community) (Apache License 2.0)
- The npm packages bundled into the extension code keep their own licenses, whose texts are in
  [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md)

Special credits to:

- [VSCode Material Icon Theme](https://github.com/PKief/vscode-material-icon-theme) for the implementation
- [Atom File Icons](https://github.com/file-icons/atom)
  and [Sublime Text A File Icon](https://github.com/SublimeText/AFileIcon) for the idea and icons
- [File-Icons](https://github.com/file-icons/source/blob/master/charmap.md)
- [FontAwesome 4.7.0](https://fontawesome.com/v4.7.0/cheatsheet/)
- [MFixx](https://github.com/file-icons/MFixx/blob/master/charmap.md)
- [Devicons](https://github.com/file-icons/DevOpicons/blob/master/charmap.md)
- [Octicons](https://octicons.github.com/)
- [Material Design Icons](https://materialdesignicons.com/)

## Related extensions

- [VSCode Material Icon Theme](https://github.com/PKief/vscode-material-icon-theme)
- [Material Icons for GitHub](https://github.com/Claudiohbsantos/github-material-icons-extension)

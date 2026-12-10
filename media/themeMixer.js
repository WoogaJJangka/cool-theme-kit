// @ts-check
// Page of the settings window (src/panels/ThemeMixerPanel.ts). The extension sends the whole state; every change is sent
// back as the new value of a setting, and the extension answers with the new state once the theme is regenerated.
(function () {
  // eslint-disable-next-line no-undef
  const vscode = acquireVsCodeApi();
  const app = /** @type {HTMLElement} */ (document.getElementById('app'));
  const fontStyle = document.createElement('style');
  document.head.append(fontStyle);

  /** @type {any} */
  let state;

  const t = (/** @type {string} */ key) => (state && state.strings[key]) || key;

  /**
   * @param {string} tag
   * @param {Record<string, any>} [props]
   * @param {Array<Node | string | null | undefined | false>} [children]
   */
  const h = (tag, props = {}, children = []) => {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      // `false` is a value like another (`spellcheck: false`): only a property left out is skipped
      if (value === undefined || value === null) continue;
      if (key === 'className') element.className = value;
      else if (key === 'text') element.textContent = value;
      else if (key.startsWith('on')) element.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key in element && key !== 'list') /** @type {any} */ (element)[key] = value;
      else element.setAttribute(key, String(value));
    }
    for (const child of children) {
      if (child !== null && child !== undefined && child !== false) element.append(child);
    }
    return element;
  };

  /** A setting was written: the theme is being regenerated until the next state (or a while, if nothing changed) */
  let pendingTimer = 0;

  const send = (/** @type {any} */ message) => {
    if (['accentColor', 'accentTargets', 'association', 'byName', 'colorByKey', 'colorLayers', 'iconLook', 'layers', 'notice', 'productByName', 'productLayers'].includes(message.type)) {
      document.body.classList.add('pending');
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => document.body.classList.remove('pending'), 30_000);
    }
    vscode.postMessage(message);
  };

  const sendLayers = () =>
    send({ layers: state.layers.map((/** @type {any} */ l) => ({ files: l.files, folders: l.folders, theme: l.theme })), type: 'layers' });
  const sendByName = () => send({ byName: state.byName, type: 'byName' });

  const label = (/** @type {string} */ id) => {
    if (state.own && id === state.own.id) return state.own.label;
    const theme = state.themes.find((/** @type {any} */ item) => item.id === id);
    return theme ? theme.label : id;
  };

  /** @param {any} icon */
  const iconElement = (icon) => {
    if (!icon) return h('span', { className: 'icon none', text: '–' });
    if (icon.kind === 'image' && icon.currentColor) {
      // drawn with the color of the text, as VS Code does for the themes with `usesCurrentColor`
      const mask = h('span', { className: 'icon mask' });
      mask.style.maskImage = `url("${icon.src}")`;
      return mask;
    }
    if (icon.kind === 'image') return h('img', { alt: '', className: 'icon', src: icon.src });

    const glyph = h('span', { className: 'icon glyph', text: icon.character });
    glyph.style.fontFamily = `"afi-${icon.font}"`;
    glyph.style.fontSize = icon.size;
    if (icon.color) glyph.style.color = icon.color;
    return glyph;
  };

  /**
   * @param {string} selected
   * @param {string[]} exclude
   */
  const themeSelect = (selected, exclude = [], withOwn = false) => {
    const ids = state.themes.map((/** @type {any} */ theme) => theme.id).filter((/** @type {string} */ id) => !exclude.includes(id));
    // this theme itself: only for a name (iconThemeByName), as its own icon before the layers
    if (withOwn && state.own) ids.unshift(state.own.id);
    if (selected && !ids.includes(selected)) ids.unshift(selected);
    return /** @type {HTMLSelectElement} */ (
      h('select', {}, ids.map((/** @type {string} */ id) => h('option', { selected: id === selected, text: label(id), value: id })))
    );
  };

  const button = (/** @type {string} */ text, /** @type {() => void} */ onClick, /** @type {Record<string, any>} */ props = {}) =>
    h('button', { onClick, text, type: 'button', ...props });

  // ---------------------------------------------------------------- Layers, like resource packs

  /**
   * Where a layer of each list sits when none of its parts is on (the settings only keep `off`), by `<list>:<theme>`:
   * kept in the state of the page so a layer turned off stays where it was
   * @type {Record<string, 'above' | 'below'>}
   */
  const places = (vscode.getState() && vscode.getState().places) || {};

  /**
   * The list of the layers of one tab, drawn like the resource packs of a game: the theme of this extension is a row of
   * its own that cannot be removed, the layers above it win over it (override) and the ones below only fill what it lacks
   * (fill), the higher the stronger. Each part (files, folders…) is ticked on or off; a part keeps the mode it had until
   * its row crosses the base (a setting written by hand can mix them).
   * @param {{ list: string, layers: any[], parts: Array<{ key: string, label: string }>, base: string, extraHead?: string[],
   *   extraCells?: (layer: any) => Node[], send: () => void }} options
   */
  const packList = ({ base, extraCells, extraHead = [], layers, list, parts, send: sendList }) => {
    const placeOf = (/** @type {any} */ layer) => {
      const modes = parts.map((part) => layer[part.key]).filter((mode) => mode !== 'off');
      if (modes.includes('override')) return 'above';
      if (modes.length > 0) return 'below';
      return places[`${list}:${layer.theme}`] || 'below';
    };
    const modeOf = (/** @type {'above' | 'below'} */ place) => (place === 'above' ? 'override' : 'fill');
    const above = layers.filter((layer) => placeOf(layer) === 'above');
    const below = layers.filter((layer) => placeOf(layer) === 'below');
    /** The rows from the top: the layers, and `null` for the base */
    const order = [...above, null, ...below];

    /** Write a new order of the rows: a layer that crossed the base takes the mode of its side for the parts that are on */
    const apply = (/** @type {any[]} */ rows) => {
      const baseIndex = rows.indexOf(null);
      rows.forEach((layer, index) => {
        if (!layer) return;
        const place = index < baseIndex ? 'above' : 'below';
        places[`${list}:${layer.theme}`] = place;
        if (placeOf(layer) === place) return;
        for (const part of parts) if (layer[part.key] !== 'off') layer[part.key] = modeOf(place);
      });
      saveState();
      layers.splice(0, layers.length, ...rows.filter(Boolean));
      render();
      sendList();
    };
    const move = (/** @type {number} */ from, /** @type {number} */ to) => {
      if (from === to || to < 0 || to >= order.length) return;
      const rows = [...order];
      const [row] = rows.splice(from, 1);
      rows.splice(to, 0, row);
      apply(rows);
    };

    /** @type {number | undefined} the row being dragged */
    let dragged;
    const dropTarget = (/** @type {DragEvent} */ event, /** @type {number} */ index) => {
      const row = /** @type {HTMLElement} */ (event.currentTarget);
      const box = row.getBoundingClientRect();
      // the upper half of a row drops before it, the lower half after it
      return event.clientY < box.top + box.height / 2 ? index : index + 1;
    };
    const dropEvents = (/** @type {number} */ index) => ({
      onDragleave: (/** @type {DragEvent} */ event) => /** @type {HTMLElement} */ (event.currentTarget).classList.remove('drop-before', 'drop-after'),
      onDragover: (/** @type {DragEvent} */ event) => {
        if (dragged === undefined) return;
        event.preventDefault();
        const before = dropTarget(event, index) === index;
        const row = /** @type {HTMLElement} */ (event.currentTarget);
        row.classList.toggle('drop-before', before);
        row.classList.toggle('drop-after', !before);
      },
      onDrop: (/** @type {DragEvent} */ event) => {
        event.preventDefault();
        if (dragged === undefined) return;
        const target = dropTarget(event, index);
        // the rows after the dragged one move up by one once it is taken out
        move(dragged, target > dragged ? target - 1 : target);
        dragged = undefined;
      },
    });

    const rows = order.map((layer, index) => {
      if (!layer) {
        return h('tr', { className: 'base', title: t('baseTitle'), ...dropEvents(index) }, [
          h('td', {}, [h('span', { className: 'handle locked', text: '🔒' }), h('strong', { text: base }), h('span', { className: 'badge base', text: t('baseBadge') })]),
          ...parts.map(() => h('td', { className: 'part', text: '—' })),
          ...extraHead.map(() => h('td', {})),
          h('td', {}),
        ]);
      }
      const place = index < order.indexOf(null) ? 'above' : 'below';
      const cells = parts.map((part) => {
        const box = /** @type {HTMLInputElement} */ (h('input', { checked: layer[part.key] !== 'off', title: part.label, type: 'checkbox' }));
        box.addEventListener('change', () => {
          places[`${list}:${layer.theme}`] = place;
          saveState();
          layer[part.key] = box.checked ? modeOf(place) : 'off';
          sendList();
        });
        // a part of a hand-written setting whose mode is not the one of its side
        const other = layer[part.key] !== 'off' && layer[part.key] !== modeOf(place);
        return h('td', { className: 'part' }, [h('label', {}, [box, other && h('span', { className: 'badge', text: t(`mode${layer[part.key] === 'fill' ? 'Fill' : 'Override'}`) })])]);
      });
      return h('tr', {
        className: place,
        draggable: 'true',
        onDragend: () => {
          dragged = undefined;
          for (const row of document.querySelectorAll('.drop-before, .drop-after')) row.classList.remove('drop-before', 'drop-after');
        },
        onDragstart: (/** @type {DragEvent} */ event) => {
          dragged = index;
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', layer.theme);
          }
        },
        ...dropEvents(index),
      }, [
        h('td', {}, [
          h('span', { className: 'handle', text: '⠿', title: t('dragRow') }),
          h('span', { text: layer.label }),
          layer.kind && h('span', { className: 'badge', text: t(layer.kind) }),
          !layer.installed && h('span', { className: 'badge', text: t('notInstalled') }),
        ]),
        ...cells,
        ...(extraCells ? extraCells(layer).map((cell) => h('td', {}, [cell])) : []),
        h('td', { className: 'actions' }, [
          button('↑', () => move(index, index - 1), { disabled: index === 0, title: t('moveUp') }),
          button('↓', () => move(index, index + 1), { disabled: index === order.length - 1, title: t('moveDown') }),
          button('✕', () => { layers.splice(layers.indexOf(layer), 1); render(); sendList(); }, { title: t('remove') }),
        ]),
      ]);
    });

    return h('table', { className: 'layers packs' }, [
      h('thead', {}, [h('tr', {}, [h('th', { text: '' }), ...parts.map((part) => h('th', { text: part.label })), ...extraHead.map((text) => h('th', { text })), h('th', { text: '' })])]),
      h('tbody', {}, rows),
    ]);
  };

  /** A layer added goes on top, like a resource pack: every part of it on, over the theme of this extension */
  const newLayer = (/** @type {string} */ list, /** @type {string} */ theme, /** @type {string[]} */ parts) => {
    places[`${list}:${theme}`] = 'above';
    saveState();
    return Object.fromEntries(parts.map((part) => [part, 'override']));
  };

  const layersSection = () => {
    const used = state.layers.map((/** @type {any} */ layer) => layer.theme);
    const available = state.themes.filter((/** @type {any} */ theme) => !used.includes(theme.id));
    const select = available.length > 0 ? themeSelect(available[0].id, used) : undefined;

    return h('section', {}, [
      h('h2', { text: t('layers') }),
      h('p', { className: 'hint', text: t('layersHint') }),
      packList({
        base: state.own.label,
        layers: state.layers,
        list: 'icons',
        parts: [{ key: 'files', label: t('files') }, { key: 'folders', label: t('folders') }],
        send: sendLayers,
      }),
      select
        ? h('div', { className: 'add' }, [
          select,
          button(t('addLayer'), () => {
            const layer = { ...newLayer('icons', select.value, ['files', 'folders']), installed: true, label: label(select.value), theme: select.value };
            state.layers.unshift(layer);
            render();
            sendLayers();
          }),
        ])
        : state.themes.length === 0 && h('p', { className: 'empty', text: t('noThemes') }),
    ]);
  };

  const byNameSection = () => {
    const rows = state.byName.map((/** @type {any} */ entry, /** @type {number} */ index) => {
      const select = themeSelect(entry.theme, [], true);
      select.addEventListener('change', () => { entry.theme = select.value; sendByName(); });
      return h('tr', {}, [
        h('td', {}, [h('code', { text: entry.key })]),
        h('td', {}, [select]),
        h('td', { className: 'actions' }, [
          button('✕', () => { state.byName.splice(index, 1); render(); sendByName(); }, { title: t('remove') }),
        ]),
      ]);
    });

    const input = /** @type {HTMLInputElement} */ (h('input', { placeholder: t('namePlaceholder'), type: 'text' }));
    const select = themeSelect(state.themes[0]?.id ?? state.own?.id, [], true);
    const add = () => {
      const key = input.value.trim();
      if (!key || !select) return;
      state.byName = state.byName.filter((/** @type {any} */ entry) => entry.key.toLowerCase() !== key.toLowerCase());
      state.byName.push({ key, theme: select.value });
      render();
      sendByName();
    };
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') add(); });

    return h('section', {}, [
      h('h2', { text: t('byName') }),
      h('p', { className: 'hint', text: t('byNameHint') }),
      state.byName.length > 0 ? h('table', { className: 'by-name' }, [h('tbody', {}, rows)]) : h('p', { className: 'empty', text: t('noByName') }),
      select && h('div', { className: 'add' }, [input, select, button(t('add'), add)]),
    ]);
  };

  /** @param {string} name */
  const togglePin = (name, /** @type {string} */ theme) => {
    const index = state.byName.findIndex((/** @type {any} */ entry) => entry.key.trim().toLowerCase() === name.toLowerCase());
    if (index !== -1 && state.byName[index].theme === theme) state.byName.splice(index, 1);
    else if (index === -1) state.byName.push({ key: name, theme });
    else state.byName[index].theme = theme;
    render();
    sendByName();
  };

  const previewSection = () => {
    const textarea = /** @type {HTMLTextAreaElement} */ (h('textarea', { rows: 6, spellcheck: false, value: state.samples.join('\n') }));
    const columns = state.columns;

    const head = h('tr', {}, [
      h('th', { text: t('name') }),
      h('th', { className: 'result', text: t('result') }),
      ...columns.map((/** @type {any} */ column) => h('th', { text: column.label, title: column.id })),
    ]);
    const rows = state.rows.map((/** @type {any} */ row) =>
      h('tr', {}, [
        h('td', { className: 'name' }, [h('code', { text: row.name })]),
        h('td', { className: 'result' }, [iconElement(row.result)]),
        ...columns.map((/** @type {any} */ column) => {
          const pinned = row.pinned === column.id;
          const icon = row.icons[column.id];
          return h('td', {}, [
            icon
              ? h('button', {
                className: pinned ? 'cell pinned' : 'cell',
                onClick: () => togglePin(row.name, column.id),
                title: `${pinned ? t('unpin') : t('pin')}: ${row.name} → ${column.label}`,
                type: 'button',
              }, [iconElement(icon)])
              : iconElement(null),
          ]);
        }),
      ]),
    );

    return h('section', {}, [
      h('h2', { text: t('preview') }),
      h('p', { className: 'hint', text: t('previewHint') }),
      h('div', { className: 'table-scroll' }, [h('table', { className: 'preview' }, [h('thead', {}, [head]), h('tbody', {}, rows)])]),
      h('details', {}, [
        h('summary', { text: t('samples') }),
        h('p', { className: 'hint', text: t('samplesHint') }),
        textarea,
        h('div', { className: 'add' }, [
          button(t('updateSamples'), () => send({ samples: textarea.value.split(/\r?\n/), type: 'samples' })),
          button(t('workspaceSamples'), () => send({ type: 'workspaceSamples' })),
          button(t('defaultSamples'), () => send({ type: 'defaultSamples' })),
        ]),
      ]),
    ]);
  };

  // ---------------------------------------------------------------- Accent and colors pages

  const APPLY_TO = ['', 'dark', 'light', 'both'];
  const APPLY_LABELS = { '': 'applyAuto', both: 'applyBoth', dark: 'applyDark', light: 'applyLight' };

  const colorLabel = (/** @type {string} */ id) => {
    const theme = state.colors.themes.find((/** @type {any} */ item) => item.id === id);
    return theme ? theme.label : id;
  };

  /**
   * @param {string} selected
   * @param {string[]} exclude
   */
  const colorThemeSelect = (selected, exclude = []) => {
    const themes = state.colors.themes.filter((/** @type {any} */ theme) => !exclude.includes(theme.id));
    const ids = themes.map((/** @type {any} */ theme) => theme.id);
    if (selected && !ids.includes(selected)) ids.unshift(selected);
    return /** @type {HTMLSelectElement} */ (
      h('select', {}, ids.map((/** @type {string} */ id) => {
        const theme = state.colors.themes.find((/** @type {any} */ item) => item.id === id);
        return h('option', { selected: id === selected, text: theme ? `${theme.label} (${t(theme.kind)})` : id, value: id });
      }))
    );
  };

  const sendColorLayers = () =>
    send({
      layers: state.colors.layers.map((/** @type {any} */ l) => ({ ...(l.applyTo ? { applyTo: l.applyTo } : {}), syntax: l.syntax, theme: l.theme, ui: l.ui })),
      type: 'colorLayers',
    });
  const sendColorByKey = () => send({ byKey: state.colors.byKey, type: 'colorByKey' });

  const colorLayersSection = () => {
    const layers = state.colors.layers;
    const applyTo = (/** @type {any} */ layer) =>
      h(
        'select',
        {
          onChange: (/** @type {Event} */ event) => {
            layer.applyTo = /** @type {HTMLSelectElement} */ (event.target).value || undefined;
            sendColorLayers();
          },
          title: t('applyTo'),
        },
        APPLY_TO.map((value) => h('option', { selected: (layer.applyTo || '') === value, text: t(/** @type {any} */ (APPLY_LABELS)[value]), value })),
      );

    const used = layers.map((/** @type {any} */ layer) => layer.theme);
    const available = state.colors.themes.filter((/** @type {any} */ theme) => !used.includes(theme.id));
    const select = available.length > 0 ? colorThemeSelect(available[0].id, used) : undefined;

    return h('section', {}, [
      h('h2', { text: t('colorLayers') }),
      h('p', { className: 'hint', text: t('colorLayersHint') }),
      packList({
        base: t('base'),
        extraCells: (layer) => [applyTo(layer)],
        extraHead: [t('applyTo')],
        layers,
        list: 'colors',
        parts: [{ key: 'ui', label: t('ui') }, { key: 'syntax', label: t('syntax') }],
        send: sendColorLayers,
      }),
      select
        ? h('div', { className: 'add' }, [
          select,
          button(t('addLayer'), () => {
            const theme = state.colors.themes.find((/** @type {any} */ item) => item.id === select.value);
            const modes = newLayer('colors', select.value, ['ui', 'syntax']);
            layers.unshift({ ...modes, installed: true, kind: theme && theme.kind, label: colorLabel(select.value), theme: select.value });
            render();
            sendColorLayers();
          }),
        ])
        : state.colors.themes.length === 0 && h('p', { className: 'empty', text: t('noColorThemes') }),
    ]);
  };

  const HEX_COLOR = /^#[\dA-Fa-f]{6}$/;
  /** The accent shown by the last preview message, and the timer that limits them while the color picker is dragged */
  let previewed = '';
  let previewTimer = 0;

  /** Show the accent at once (the extension writes its colors for the moment), at most every 150 ms */
  const previewAccent = (/** @type {string} */ value) => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      if (value === previewed) return;
      previewed = value;
      vscode.postMessage({ accent: value, type: 'accentPreview' });
    }, 150);
  };

  /**
   * The accent color: a picker (`input` while it is dragged shows the color, `change` when it closes keeps it), named
   * swatches, a text field for #rrggbb, a way back to the Islands blue, and the parts `accentTargets` also paints
   */
  const accentSection = () => {
    const colors = state.colors;
    const value = colors.accent || colors.accentDefault;
    const sendAccent = (/** @type {string} */ accent) => {
      clearTimeout(previewTimer);
      previewed = '';
      colors.accent = accent.toLowerCase() === colors.accentDefault ? '' : accent.toLowerCase();
      render();
      send({ accent: colors.accent, type: 'accentColor' });
    };
    const picker = /** @type {HTMLInputElement} */ (h('input', { className: 'accent-picker', title: t('accent'), type: 'color' }));
    picker.value = value;
    picker.addEventListener('input', () => previewAccent(picker.value));
    picker.addEventListener('change', () => sendAccent(picker.value));

    const hex = /** @type {HTMLInputElement} */ (h('input', {
      'aria-label': t('accentHex'),
      className: 'accent-hex',
      maxLength: 7,
      placeholder: t('accentHex'),
      spellcheck: false,
      type: 'text',
      value,
    }));
    hex.addEventListener('input', () => {
      const valid = HEX_COLOR.test(hex.value.trim());
      hex.classList.toggle('invalid', !valid);
      if (valid) previewAccent(hex.value.trim().toLowerCase());
    });
    hex.addEventListener('change', () => {
      if (HEX_COLOR.test(hex.value.trim())) sendAccent(hex.value.trim());
    });

    const swatches = colors.accentPresets.map((/** @type {any} */ preset) =>
      h('button', {
        'aria-label': `${preset.name} ${preset.color}`,
        className: `swatch${value === preset.color ? ' selected' : ''}`,
        onclick: () => sendAccent(preset.color),
        style: `background:${preset.color}`,
        title: `${preset.name} ${preset.color}`,
        type: 'button',
      }),
    );

    const targets = colors.accentTargetChoices.map((/** @type {any} */ choice) => {
      const box = /** @type {HTMLInputElement} */ (h('input', { checked: colors.accentTargets.includes(choice.id), type: 'checkbox' }));
      box.addEventListener('change', () => {
        colors.accentTargets = colors.accentTargetChoices
          .map((/** @type {any} */ item) => item.id)
          .filter((/** @type {string} */ id) => (id === choice.id ? box.checked : colors.accentTargets.includes(id)));
        send({ targets: colors.accentTargets, type: 'accentTargets' });
      });
      return h('label', { className: 'accent-target' }, [box, t(choice.label)]);
    });

    return h('section', {}, [
      h('h2', { text: t('accent') }),
      h('p', { className: 'hint', text: t('accentHint') }),
      h('div', { className: 'accent' }, [
        picker,
        hex,
        ...swatches,
        colors.accent ? button(t('accentReset'), () => sendAccent(colors.accentDefault)) : undefined,
      ]),
      h('div', { className: 'accent-targets' }, [h('span', { text: t('accentTargets') }), ...targets]),
    ]);
  };

  const colorByKeySection = () => {
    const entries = state.colors.byKey;
    const rows = entries.map((/** @type {any} */ entry, /** @type {number} */ index) => {
      const select = colorThemeSelect(entry.theme);
      select.addEventListener('change', () => { entry.theme = select.value; sendColorByKey(); });
      return h('tr', {}, [
        h('td', {}, [h('code', { text: entry.key })]),
        h('td', {}, [select]),
        h('td', { className: 'actions' }, [button('✕', () => { entries.splice(index, 1); render(); sendColorByKey(); }, { title: t('remove') })]),
      ]);
    });

    const input = /** @type {HTMLInputElement} */ (h('input', { placeholder: t('keyPlaceholder'), type: 'text' }));
    const select = state.colors.themes.length > 0 ? colorThemeSelect(state.colors.themes[0].id) : undefined;
    const add = () => {
      const key = input.value.trim();
      if (!key || !select) return;
      state.colors.byKey = entries.filter((/** @type {any} */ entry) => entry.key !== key);
      state.colors.byKey.push({ key, theme: select.value });
      render();
      sendColorByKey();
    };
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') add(); });

    return h('section', {}, [
      h('h2', { text: t('colorByKey') }),
      h('p', { className: 'hint', text: t('colorByKeyHint') }),
      entries.length > 0 ? h('table', { className: 'by-name' }, [h('tbody', {}, rows)]) : h('p', { className: 'empty', text: t('noColorByKey') }),
      select && h('div', { className: 'add' }, [input, select, button(t('add'), add)]),
    ]);
  };

  const colorPreviewSection = () => {
    const columns = state.colors.preview;
    const head = h('tr', {}, [h('th', { text: '' }), ...columns.map((/** @type {any} */ column) => h('th', { className: column.id === 'result' ? 'result' : undefined, text: column.label }))]);
    const swatchRows = state.colors.previewColors.map((/** @type {string} */ key) =>
      h('tr', {}, [
        h('td', { className: 'name' }, [h('code', { text: key })]),
        ...columns.map((/** @type {any} */ column) => {
          const value = column.colors[key];
          const swatch = h('span', { className: value ? 'swatch' : 'swatch none', title: value || '–' });
          if (value) swatch.style.background = value;
          return h('td', { className: column.id === 'result' ? 'result' : undefined }, [swatch, h('span', { className: 'hex', text: value || '–' })]);
        }),
      ]),
    );
    const codeRow = h('tr', {}, [
      h('td', { className: 'name' }, [h('code', { text: 'Python' })]),
      ...columns.map((/** @type {any} */ column) => {
        const block = h('pre', { className: 'code' }, column.code.map((/** @type {any[]} */ line) =>
          h('div', {}, line.map((part) => {
            const span = h('span', { text: part.text });
            if (part.foreground) span.style.color = part.foreground;
            if (part.fontStyle && part.fontStyle.includes('italic')) span.style.fontStyle = 'italic';
            if (part.fontStyle && part.fontStyle.includes('bold')) span.style.fontWeight = 'bold';
            if (part.fontStyle && part.fontStyle.includes('underline')) span.style.textDecoration = 'underline';
            return span;
          })),
        ));
        if (column.colors['editor.background']) block.style.background = column.colors['editor.background'];
        if (column.colors['editor.foreground']) block.style.color = column.colors['editor.foreground'];
        return h('td', { className: column.id === 'result' ? 'result' : undefined }, [block]);
      }),
    ]);

    return h('section', {}, [
      h('h2', { text: t('colorPreview') }),
      h('p', { className: 'hint', text: t('colorPreviewHint') }),
      h('div', { className: 'table-scroll' }, [h('table', { className: 'preview colors' }, [h('thead', {}, [head]), h('tbody', {}, [codeRow, ...swatchRows])])]),
    ]);
  };

  // ---------------------------------------------------------------- Product icons page


  const productLabel = (/** @type {string} */ id) => {
    const theme = state.product.themes.find((/** @type {any} */ item) => item.id === id);
    return theme ? theme.label : id;
  };

  /**
   * @param {string} selected
   * @param {string[]} exclude
   */
  const productThemeSelect = (selected, exclude = []) => {
    const ids = state.product.themes.map((/** @type {any} */ theme) => theme.id).filter((/** @type {string} */ id) => !exclude.includes(id));
    if (selected && !ids.includes(selected)) ids.unshift(selected);
    return /** @type {HTMLSelectElement} */ (
      h('select', {}, ids.map((/** @type {string} */ id) => h('option', { selected: id === selected, text: productLabel(id), value: id })))
    );
  };

  const sendProductLayers = () =>
    send({ layers: state.product.layers.map((/** @type {any} */ l) => ({ mode: l.mode, theme: l.theme })), type: 'productLayers' });
  const sendProductByName = () => send({ byName: state.product.byName, type: 'productByName' });

  const productLayersSection = () => {
    const layers = state.product.layers;
    const used = layers.map((/** @type {any} */ layer) => layer.theme);
    const available = state.product.themes.filter((/** @type {any} */ theme) => !used.includes(theme.id));
    const select = available.length > 0 ? productThemeSelect(available[0].id, used) : undefined;
    const base = state.product.columns.find((/** @type {any} */ column) => column.id === 'base');

    return h('section', {}, [
      h('h2', { text: t('productLayers') }),
      h('p', { className: 'hint', text: t('productLayersHint') }),
      packList({
        base: base ? base.label : 'Cool Islands Icons',
        layers,
        list: 'product',
        parts: [{ key: 'mode', label: t('use') }],
        send: sendProductLayers,
      }),
      select
        ? h('div', { className: 'add' }, [
          select,
          button(t('addLayer'), () => {
            layers.unshift({ ...newLayer('product', select.value, ['mode']), installed: true, label: productLabel(select.value), theme: select.value });
            render();
            sendProductLayers();
          }),
        ])
        : state.product.themes.length === 0 && h('p', { className: 'empty', text: t('noProductThemes') }),
    ]);
  };

  const productByNameSection = () => {
    const entries = state.product.byName;
    const rows = entries.map((/** @type {any} */ entry, /** @type {number} */ index) => {
      const select = productThemeSelect(entry.theme);
      select.addEventListener('change', () => { entry.theme = select.value; sendProductByName(); });
      return h('tr', {}, [
        h('td', {}, [h('code', { text: entry.key })]),
        h('td', {}, [select]),
        h('td', { className: 'actions' }, [button('✕', () => { entries.splice(index, 1); render(); sendProductByName(); }, { title: t('remove') })]),
      ]);
    });
    const input = /** @type {HTMLInputElement} */ (h('input', { placeholder: t('productKeyPlaceholder'), type: 'text' }));
    const select = state.product.themes.length > 0 ? productThemeSelect(state.product.themes[0].id) : undefined;
    const add = () => {
      const key = input.value.trim();
      if (!key || !select) return;
      state.product.byName = entries.filter((/** @type {any} */ entry) => entry.key !== key);
      state.product.byName.push({ key, theme: select.value });
      render();
      sendProductByName();
    };
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') add(); });

    return h('section', {}, [
      h('h2', { text: t('productByName') }),
      h('p', { className: 'hint', text: t('productByNameHint') }),
      entries.length > 0 ? h('table', { className: 'by-name' }, [h('tbody', {}, rows)]) : h('p', { className: 'empty', text: t('noProductByName') }),
      select && h('div', { className: 'add' }, [input, select, button(t('add'), add)]),
    ]);
  };

  const productPreviewSection = () => {
    const columns = state.product.columns;
    const head = h('tr', {}, [h('th', { text: '' }), ...columns.map((/** @type {any} */ column) => h('th', { className: column.id === 'result' ? 'result' : undefined, text: column.label }))]);
    const rows = state.product.icons.map((/** @type {string} */ icon) =>
      h('tr', {}, [
        h('td', { className: 'name' }, [h('code', { text: icon })]),
        ...columns.map((/** @type {any} */ column) => {
          const glyph = column.glyphs[icon];
          const cell = glyph
            ? h('span', { className: 'icon glyph product', text: glyph.character })
            : h('span', { className: 'icon none', text: '–', title: t('vscodeIcon') });
          if (glyph) cell.style.fontFamily = `"afi-${glyph.font}"`;
          return h('td', { className: column.id === 'result' ? 'result' : undefined }, [cell]);
        }),
      ]),
    );
    return h('section', {}, [
      h('h2', { text: t('productPreview') }),
      h('p', { className: 'hint', text: t('productPreviewHint') }),
      h('div', { className: 'table-scroll' }, [h('table', { className: 'preview' }, [h('thead', {}, [head]), h('tbody', {}, rows)])]),
    ]);
  };

  // ---------------------------------------------------------------- Overview and general pages

  /**
   * Run a command of the extension: the panel runs only the ones it knows, with the arguments they take
   * @param {string} command
   * @param {string} [argument]
   */
  const run = (command, argument) =>
    vscode.postMessage(argument === undefined ? { command, type: 'run' } : { argument, command, type: 'run' });

  /**
   * One part of the kit: whether it is in use, the buttons to use it, and the page to customize it
   * @param {string} title
   * @param {boolean} used
   * @param {Node[]} actions
   * @param {{ hint?: string, page?: string }} [more]
   */
  const kitCard = (title, used, actions, { hint, page } = {}) =>
    h('div', { className: used ? 'card used' : 'card' }, [
      h('h3', { text: title }),
      h('span', { className: used ? 'status on' : 'status', text: t(used ? 'inUse' : 'notInUse') }),
      hint ? h('p', { className: 'hint', text: hint }) : undefined,
      h('div', { className: 'card-actions' }, [...actions, page ? button(t('open'), () => go(page), { className: 'link' }) : undefined]),
    ]);

  const kitSection = () =>
    h('section', {}, [
      h('h2', { text: t('kit') }),
      h('p', { className: 'hint', text: t('kitHint') }),
      h('div', { className: 'cards' }, [
        kitCard(t('cardIcons'), state.active, state.active ? [] : [button(t('useTheme'), () => run('useTheme', 'icons'))], { page: 'icons' }),
        kitCard(
          t('cardColors'),
          state.colorActive,
          state.colorActive ? [] : [button(t('useDark'), () => run('useTheme', 'dark')), button(t('useLight'), () => run('useTheme', 'light'))],
          { page: 'accent' },
        ),
        kitCard(t('cardProduct'), state.productActive, state.productActive ? [] : [button(t('useTheme'), () => run('useTheme', 'product'))], { page: 'product' }),
        kitCard(
          t('cardFonts'),
          state.fontsActive,
          [state.fontsActive ? button(t('removeFonts'), () => run('removeJetBrainsFonts')) : button(t('useFonts'), () => run('useJetBrainsFonts'))],
          { hint: t('fontsHint') },
        ),
      ]),
    ]);

  /** The built-in combinations of themes: the command `choosePreset`, with its own preview */
  const presetBar = () =>
    h('div', { className: 'presets' }, [
      button(t('presets'), () => run('choosePreset')),
      h('span', { className: 'hint', text: t('presetsHint') }),
    ]);

  const noticesSection = () =>
    h('section', {}, [
      h('h2', { text: t('notices') }),
      h('div', { className: 'checks' }, [
        ['showWelcomeMessage', 'noticeWelcome'],
        ['showUpdateMessage', 'noticeUpdate'],
        ['showReloadMessage', 'noticeReload'],
        ['showFontMessage', 'noticeFont'],
      ].map(([key, text]) =>
        h('label', { className: 'check' }, [
          h('input', { checked: Boolean(state.notices && state.notices[key]), onChange: (/** @type {Event} */ event) => send({ key, on: /** @type {HTMLInputElement} */ (event.target).checked, type: 'notice' }), type: 'checkbox' }),
          t(text),
        ]),
      )),
    ]);

  const presetsSection = () =>
    h('section', {}, [
      h('h2', { text: t('presetsTitle') }),
      h('div', { className: 'presets' }, [
        button(t('presets'), () => run('choosePreset')),
        button(t('undoPreset'), () => run('undoPreset'), { disabled: !state.undo }),
      ]),
      h('p', { className: 'hint', text: t('presetsHint') }),
    ]);

  const maintenanceSection = () =>
    h('section', {}, [
      h('h2', { text: t('maintenance') }),
      h('div', { className: 'row' }, [button(t('copyDiagnostics'), () => run('copyDiagnostics')), h('span', { className: 'hint', text: t('copyDiagnosticsHint') })]),
      h('div', { className: 'row' }, [button(t('restoreDefaults'), () => run('restoreDefaultConfig')), h('span', { className: 'hint', text: t('restoreDefaultsHint') })]),
    ]);

  // ---------------------------------------------------------------- Pages and navigation

  // The page is dropped by VS Code when its tab is hidden and loaded again when shown: the page shown and the scroll
  // position are kept in the state of the page, the rest comes from the extension (`ready`). A state saved by a version
  // with tabs has `tab`: the mixers kept their ids.
  const saved = vscode.getState() || {};
  /** @type {string} */
  let page = saved.page || saved.tab || 'overview';
  let scroll = saved.scroll || 0;
  let restoreScroll = scroll > 0;
  const saveState = () => vscode.setState({ draft, page, places, scroll });

  let scrollFrame = 0;
  window.addEventListener('scroll', () => {
    if (scrollFrame || restoreScroll) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      scroll = Math.round(window.scrollY);
      saveState();
    });
  });

  /** A theme VS Code reads only on a reload was rewritten: the notice of the extension may have gone to the notification center */
  const reloadBar = (/** @type {'colors' | 'product'} */ kind) =>
    state.reload && state.reload[kind]
      ? h('div', { className: 'reload' }, [h('span', { text: t('reloadNeeded') }), button(t('reloadWindow'), () => vscode.postMessage({ type: 'reload' }))])
      : undefined;

  const warning = (/** @type {boolean} */ active, /** @type {string} */ key) => (active ? undefined : h('p', { className: 'warning', text: t(key) }));


  // ---------------------------------------------------------------- File icons: a draft with a preview

  /**
   * The settings of the page of the file icons changed and not applied yet, kept with the page: the icons are drawn
   * again for each change of a setting (thousands of files), so the changes are applied together
   * @type {Record<string, any>}
   */
  let draft = (saved.draft && typeof saved.draft === 'object') ? saved.draft : {};
  /** @type {{ rows: Array<{ current: string | null, draft: string | null, name: string }>, styles: Record<string, Array<{ name: string, src: string | null }>> } | null} */
  let lookPreview = null;
  let previewId = 0;
  let previewAsked = '';
  /** @type {any} */
  let lookTimer = 0;

  const lookValue = (/** @type {string} */ key) => (key in draft ? draft[key] : state.iconLook.settings[key]);

  /** Ask the extension for the icons of the draft once the changes stop for a moment: only the answer to the last request is shown */
  const askPreview = (now = false) => {
    clearTimeout(lookTimer);
    const ask = () => {
      const asked = JSON.stringify([state.iconLook, draft]);
      if (asked === previewAsked) return;
      previewAsked = asked;
      previewId += 1;
      vscode.postMessage({ draft, id: previewId, type: 'iconPreview' });
    };
    if (now) ask();
    else lookTimer = setTimeout(ask, 150);
  };

  /** Change a setting of the draft: a value equal to the setting leaves the draft */
  const setDraft = (/** @type {string} */ key, /** @type {any} */ value) => {
    if (value === state.iconLook.settings[key]) delete draft[key];
    else draft[key] = value;
    saveState();
    askPreview();
  };

  /** The settings the extension now has leave the draft: once applied, or changed elsewhere to the same value */
  const pruneDraft = () => {
    if (!state.iconLook) return;
    const kept = Object.keys(draft).filter((key) => key in state.iconLook.settings && draft[key] !== state.iconLook.settings[key]);
    if (kept.length === Object.keys(draft).length) return;
    draft = Object.fromEntries(kept.map((key) => [key, draft[key]]));
    saveState();
  };

  const STYLES = [
    ['glass', 'styleGlass', 'styleGlassHint'],
    ['glossy', 'styleGlossy', 'styleGlossyHint'],
    ['tile', 'styleTile', 'styleTileHint'],
    ['flat', 'styleFlat', 'styleFlatHint'],
  ];
  /** The icons of each card of a style, filled when the preview comes */
  const styleStrips = new Map();
  const lookBar = h('div', { className: 'look-bar' });
  const lookPreviewBox = h('div', { className: 'look-preview' });

  const lookIcon = (/** @type {string | null} */ src, /** @type {string} */ name) =>
    src ? h('img', { alt: name, className: 'look-icon', src, title: name }) : h('span', { className: 'look-icon none', title: name });

  /** The parts of the page that follow the draft and the preview, without drawing the controls again (a slider keeps its drag) */
  const refreshLook = () => {
    const changed = Object.keys(draft).length > 0;
    lookBar.classList.toggle('changed', changed);
    lookBar.replaceChildren(
      h('span', { className: 'look-status', text: t(changed ? 'draftChanged' : 'draftNone') }),
      button(t('defaultValue'), () => {
        for (const [key, value] of Object.entries(state.iconLook.defaults)) setDraft(key, value);
        render();
      }),
      button(t('discard'), () => {
        draft = {};
        saveState();
        askPreview(true);
        render();
      }, { disabled: !changed }),
      button(t('apply'), () => send({ settings: draft, type: 'iconLook' }), { className: 'primary', disabled: !changed }),
    );

    const rows = lookPreview ? lookPreview.rows : [];
    lookPreviewBox.replaceChildren(
      h('h2', { text: t('preview') }),
      h('table', { className: 'look-table' }, [
        h('thead', {}, [h('tr', {}, [h('th', { text: '' }), h('th', { text: t('now') }), h('th', { text: t('afterApply') })])]),
        h('tbody', {}, rows.map((row) =>
          h('tr', { className: row.current === row.draft ? '' : 'changed' }, [
            h('td', { className: 'name', text: row.name }),
            h('td', {}, [lookIcon(row.current, row.name)]),
            h('td', {}, [lookIcon(row.draft, row.name)]),
          ]),
        )),
      ]),
      h('p', { className: 'hint', text: t('lookPreviewHint') }),
    );

    for (const [style, strip] of styleStrips) {
      const icons = (lookPreview && lookPreview.styles[style]) || [];
      strip.replaceChildren(...icons.map((icon) => lookIcon(icon.src, icon.name)));
    }
  };

  const styleSection = () =>
    h('section', {}, [
      h('h2', { text: t('iconStyle') }),
      h('p', { className: 'hint', text: t('iconStyleHint') }),
      h('div', { 'aria-label': t('iconStyle'), className: 'styles', role: 'radiogroup' }, STYLES.map(([style, name, hint]) => {
        const strip = h('span', { className: 'strip' });
        styleStrips.set(style, strip);
        const selected = lookValue('iconStyle') === style;
        return h('button', {
          'aria-checked': String(selected),
          className: selected ? 'style-card selected' : 'style-card',
          onClick: () => {
            setDraft('iconStyle', style);
            render();
          },
          role: 'radio',
          type: 'button',
        }, [strip, h('strong', { text: t(name) }), h('span', { className: 'hint', text: t(hint) })]);
      })),
    ]);

  /** A setting on or off */
  const lookCheck = (/** @type {string} */ key, /** @type {string} */ text) =>
    h('label', { className: 'check' }, [
      h('input', {
        checked: Boolean(lookValue(key)),
        onChange: (/** @type {Event} */ event) => {
          setDraft(key, /** @type {HTMLInputElement} */ (event.target).checked);
          render();
        },
        type: 'checkbox',
      }),
      t(text),
    ]);

  /** `#abc` -> `#aabbcc`: the field of a color takes the long form only */
  const longColor = (/** @type {string} */ color) =>
    /^#[\dA-Fa-f]{3}$/.test(color) ? `#${[...color.slice(1)].map((digit) => digit + digit).join('')}` : color;

  const lookColor = (/** @type {string} */ key, /** @type {string} */ text, disabled = false) =>
    h('label', { className: 'row' }, [
      h('span', { text: t(text) }),
      h('input', {
        disabled,
        onChange: (/** @type {Event} */ event) => {
          setDraft(key, /** @type {HTMLInputElement} */ (event.target).value.toLowerCase());
          render();
        },
        type: 'color',
        value: longColor(String(lookValue(key))),
      }),
    ]);

  /** A share from 0 to 1, shown in percent */
  const lookShare = (/** @type {string} */ key, /** @type {string} */ text) => {
    const percent = (/** @type {number} */ value) => `${Math.round(value * 100)}%`;
    const shown = h('span', { className: 'range-value', text: percent(Number(lookValue(key))) });
    return h('label', { className: 'row range' }, [
      h('span', { text: t(text) }),
      h('input', {
        max: '1',
        min: '0',
        onInput: (/** @type {Event} */ event) => {
          const value = Number(/** @type {HTMLInputElement} */ (event.target).value);
          shown.textContent = percent(value);
          setDraft(key, value);
          refreshLook();
        },
        step: '0.05',
        type: 'range',
        value: String(lookValue(key)),
      }),
      shown,
    ]);
  };

  const roleSection = () =>
    h('section', {}, [
      h('h2', { text: t('roleMarks') }),
      lookCheck('roleMarks', 'roleMarksLabel'),
      h('p', { className: 'hint', text: t('roleMarksHint') }),
    ]);

  const folderSection = () =>
    h('section', {}, [
      h('h2', { text: t('folderTheme') }),
      h('select', {
        'aria-label': t('folderTheme'),
        onChange: (/** @type {Event} */ event) => {
          setDraft('folderTheme', /** @type {HTMLSelectElement} */ (event.target).value);
          render();
        },
      }, [
        ['specific', 'folderThemeSpecific'],
        ['classic', 'folderThemeClassic'],
        ['none', 'folderThemeNone'],
      ].map(([value, text]) => h('option', { selected: lookValue('folderTheme') === value, text: t(text), value }))),
      lookColor('folderColor', 'folderColor', state.iconLook.accentFolders),
      state.iconLook.accentFolders
        ? h('p', { className: 'hint' }, [t('folderColorAccent'), ' ', button(t('open'), () => go('accent'), { className: 'link' })])
        : undefined,
    ]);

  const effectsSection = () =>
    h('section', {}, [
      h('h2', { text: t('effects') }),
      h('p', { className: 'hint', text: t('effectsHint') }),
      lookShare('opacity', 'opacity'),
      lookShare('saturation', 'saturation'),
      lookCheck('monochrome', 'monochrome'),
      lookValue('monochrome') ? lookColor('monochromeColor', 'monochromeColor') : undefined,
    ]);

  /** The page of the file icons: the settings on the left, the icons now and with the draft on the right */
  const filesPage = () => {
    styleStrips.clear();
    const controls = h('div', { className: 'look-controls' }, [styleSection(), roleSection(), folderSection(), effectsSection()]);
    refreshLook();
    // at once when the page opens; after a change, once the changes stop
    askPreview(previewId === 0);
    return [warning(state.active, 'inactive'), h('div', { className: 'look' }, [controls, h('aside', { className: 'look-side' }, [lookPreviewBox])]), lookBar];
  };

  // ---------------------------------------------------------------- Names: an icon of their own

  /** The kinds of names, their title, and what the field of the name asks for */
  const NAME_KINDS = [
    ['files', 'kindFiles', 'namesKeyFiles'],
    ['folders', 'kindFolders', 'namesKeyFolders'],
    ['languages', 'kindLanguages', 'namesKeyLanguages'],
  ];
  /** The most icons offered at once: the others are found by searching */
  const CHOICES = 60;

  /** The name being given an icon; `previous`: the row being changed (its kind and name) */
  /** @type {{ kind: string, key: string, value: string, previous?: { kind: string, key: string } }} */
  const editor = { kind: 'files', key: '', value: '' };
  let iconQuery = '';
  /** The icons drawn by the extension, by `<kind>:<value>`: dropped with each state, which may change how they look */
  /** @type {Record<string, string | null>} */
  let drawn = {};
  /** The icons of the state before, shown until those of this state come: no blank icons for a moment */
  /** @type {Record<string, string | null>} */
  let stale = {};
  const asked = new Set();
  let iconsId = 0;
  /** The answers to the requests made before the last state are of other settings */
  let iconsSince = 0;
  let svgId = 0;

  const iconKey = (/** @type {string} */ kind, /** @type {string} */ value) => `${kind}:${value}`;

  /** An icon drawn by the extension, or its place while it is asked for */
  const drawnIcon = (/** @type {string} */ kind, /** @type {string} */ value, /** @type {any[]} */ wanted) => {
    const key = iconKey(kind, value);
    if (drawn[key] === undefined) wanted.push({ kind, value });
    const src = drawn[key] === undefined ? stale[key] : drawn[key];
    return src ? h('img', { alt: '', className: 'look-icon', src }) : h('span', { className: 'look-icon none' });
  };

  /** Ask for the icons not drawn yet, in one request */
  const askIcons = (/** @type {Array<{ kind: string, value: string }>} */ wanted) => {
    const missing = [];
    for (const icon of wanted) {
      const key = iconKey(icon.kind, icon.value);
      if (asked.has(key) || missing.length === 120) continue;
      asked.add(key);
      missing.push(icon);
    }
    if (missing.length === 0) return;
    iconsId += 1;
    vscode.postMessage({ icons: missing, id: iconsId, type: 'icons' });
  };

  /** The icons a name of the kind can get that match the search: the names starting with it first */
  const iconChoices = () => {
    const list = state.associations.icons[editor.kind === 'folders' ? 'folders' : 'files'];
    const query = fold(iconQuery.trim());
    if (!query) return list.slice(0, CHOICES);
    const found = list.filter((/** @type {string} */ name) => fold(name).includes(query));
    return [...found.filter((/** @type {string} */ name) => fold(name).startsWith(query)), ...found.filter((/** @type {string} */ name) => !fold(name).startsWith(query))].slice(0, CHOICES);
  };

  // The fields of the editor are made once: the page is drawn again on each state and answer, and they keep their focus
  const kindSelect = /** @type {HTMLSelectElement} */ (h('select', {
    onChange: (/** @type {Event} */ event) => {
      editor.kind = /** @type {HTMLSelectElement} */ (event.target).value;
      // a bundled icon of files is no folder icon: the icon is chosen again
      if (!/\.svg$/i.test(editor.value)) editor.value = '';
      refreshNames();
    },
  }));
  const keyInput = /** @type {HTMLInputElement} */ (h('input', {
    className: 'names-key',
    list: 'names-languages',
    onInput: (/** @type {Event} */ event) => {
      editor.key = /** @type {HTMLInputElement} */ (event.target).value;
      refreshNames();
    },
    spellcheck: false,
    type: 'text',
  }));
  const languageList = h('datalist', { id: 'names-languages' });
  const iconSearch = /** @type {HTMLInputElement} */ (h('input', {
    className: 'names-search',
    onInput: (/** @type {Event} */ event) => {
      iconQuery = /** @type {HTMLInputElement} */ (event.target).value;
      refreshNames();
    },
    spellcheck: false,
    type: 'search',
  }));
  const choicesBox = h('div', { className: 'choices' });
  const chosenBox = h('div', { className: 'row chosen' });
  const editorTitle = h('h2');
  const editorSection = h('section', { className: 'names-editor' }, [
    editorTitle,
    h('p', { className: 'hint names-hint' }),
    h('div', { className: 'row' }, [kindSelect, keyInput, languageList]),
    iconSearch,
    choicesBox,
    chosenBox,
  ]);
  const namesRows = h('div', { className: 'names-rows' });

  const resetEditor = () => {
    editor.key = '';
    editor.value = '';
    editor.previous = undefined;
    iconQuery = '';
    keyInput.value = '';
    iconSearch.value = '';
  };

  const saveName = () => {
    const key = editor.key.trim();
    if (!key || !editor.value) return;
    const previous = editor.previous;
    // a row moved to another kind leaves its setting
    if (previous && previous.kind !== editor.kind) send({ key: previous.key, kind: previous.kind, type: 'association', value: null });
    send({
      key,
      kind: editor.kind,
      ...(previous && previous.kind === editor.kind ? { previous: previous.key } : {}),
      type: 'association',
      value: editor.value,
    });
    resetEditor();
    refreshNames();
  };

  /** The rows of a kind: their icon, name and icon name, with what to do with them */
  const nameRows = (/** @type {string} */ kind, /** @type {string} */ title, /** @type {any[]} */ wanted) => {
    /** @type {Array<{ key: string, state: string, value: string }>} */
    const rows = state.associations[kind];
    return h('section', {}, [
      h('h2', { text: t(title) }),
      rows.length === 0
        ? h('p', { className: 'empty', text: t('namesNone') })
        : h('table', { className: 'names' }, [
            h('tbody', {}, rows.map((row) =>
              h('tr', { className: row.state === 'ok' ? '' : 'broken' }, [
                h('td', {}, [drawnIcon(kind, row.value, wanted)]),
                h('td', {}, [h('code', { text: row.key })]),
                h('td', { className: 'value', text: row.value, title: row.value }),
                h('td', { className: 'warning-text', text: row.state === 'ok' ? '' : t(row.state === 'missing' ? 'namesMissing' : 'namesUnknown') }),
                h('td', { className: 'actions' }, [
                  button(t('namesChange'), () => {
                    Object.assign(editor, { key: row.key, kind, previous: { key: row.key, kind }, value: row.value });
                    keyInput.value = row.key;
                    refreshNames();
                    window.scrollTo(0, 0);
                    keyInput.focus();
                  }, { className: 'link' }),
                  button(t('remove'), () => send({ key: row.key, kind, type: 'association', value: null }), { className: 'link' }),
                ]),
              ]),
            )),
          ]),
    ]);
  };

  /** The editor and the rows, without making the fields again */
  const refreshNames = () => {
    if (!state || !state.associations) return;
    /** @type {any[]} */
    const wanted = [];
    const kind = NAME_KINDS.find((item) => item[0] === editor.kind) || NAME_KINDS[0];

    editorTitle.textContent = t(editor.previous ? 'namesEdit' : 'namesAdd');
    /** @type {HTMLElement} */ (editorSection.querySelector('.names-hint')).textContent = t('namesHint');
    kindSelect.replaceChildren(...NAME_KINDS.map(([id, title]) => h('option', { selected: id === editor.kind, text: t(title), value: id })));
    kindSelect.setAttribute('aria-label', t('namesKind'));
    keyInput.placeholder = t(kind[2]);
    keyInput.setAttribute('aria-label', t(kind[2]));
    // the language ids are offered for languages only
    if (editor.kind === 'languages') keyInput.setAttribute('list', 'names-languages');
    else keyInput.removeAttribute('list');
    languageList.replaceChildren(...state.associations.languageIds.map((/** @type {string} */ id) => h('option', { value: id })));
    iconSearch.placeholder = t('namesSearchIcon');
    iconSearch.setAttribute('aria-label', t('namesSearchIcon'));

    const choices = iconChoices();
    choicesBox.replaceChildren(
      ...(choices.length === 0
        ? [h('p', { className: 'empty', text: t('namesNoMatch') })]
        : choices.map((/** @type {string} */ name) =>
            h('button', {
              'aria-pressed': String(name === editor.value),
              className: name === editor.value ? 'choice selected' : 'choice',
              onClick: () => {
                editor.value = name;
                refreshNames();
              },
              title: name,
              type: 'button',
            }, [drawnIcon(editor.kind, name, wanted), h('span', { text: name })]),
          )),
    );

    /** @type {Array<Node | undefined>} */
    const chosen = [
      h('span', { className: 'hint', text: `${t('namesChosen')} ` }),
      editor.value ? h('code', { text: editor.value }) : h('span', { className: 'hint', text: t('namesNoIcon') }),
      button(t('namesSvg'), () => {
        svgId += 1;
        vscode.postMessage({ id: svgId, type: 'chooseSvg' });
      }, { title: t('namesSvgHint') }),
      h('span', { className: 'spacer' }),
      editor.previous ? button(t('namesCancel'), () => {
        resetEditor();
        refreshNames();
      }) : undefined,
      button(t(editor.previous ? 'namesSave' : 'add'), saveName, { className: 'primary', disabled: !editor.key.trim() || !editor.value }),
    ];
    chosenBox.replaceChildren(...chosen.filter((child) => child !== undefined));

    namesRows.replaceChildren(...NAME_KINDS.map(([id, title]) => nameRows(id, title, wanted)));
    askIcons(wanted);
  };

  const namesPage = () => {
    refreshNames();
    return [warning(state.active, 'inactive'), editorSection, namesRows];
  };

  /**
   * The pages, in the order of the navigation: their group, the words a search finds them by (their title, keywords
   * and the titles of their sections), and their content
   * @returns {Array<{ id: string, group?: string, label: string, words: string[], content: () => Array<Node | undefined> }>}
   */
  const pages = () => [
    {
      content: () => [kitSection(), h('section', {}, [h('h2', { text: t('presetsTitle') }), presetBar()])],
      id: 'overview',
      label: t('pageOverview'),
      words: [t('keywordsOverview'), t('kit'), t('presetsTitle')],
    },
    {
      content: () => [noticesSection(), presetsSection(), maintenanceSection()],
      id: 'general',
      label: t('pageGeneral'),
      words: [t('keywordsGeneral'), t('notices'), t('presetsTitle'), t('maintenance')],
    },
    {
      content: () => [warning(state.colorActive, 'colorInactive'), reloadBar('colors'), accentSection()],
      group: t('groupColors'),
      id: 'accent',
      label: t('pageAccent'),
      words: [t('keywordsAccent'), t('accent'), t('accentTargets')],
    },
    {
      content: () => [warning(state.colorActive, 'colorInactive'), reloadBar('colors'), colorLayersSection(), colorByKeySection(), colorPreviewSection()],
      group: t('groupColors'),
      id: 'colors',
      label: t('pageColors'),
      words: [t('keywordsColors'), t('colorLayers'), t('colorByKey'), t('colorPreview')],
    },
    {
      content: filesPage,
      group: t('groupIcons'),
      id: 'files',
      label: t('pageFiles'),
      words: [t('keywordsFiles'), t('iconStyle'), t('roleMarks'), t('folderTheme'), t('effects')],
    },
    {
      content: namesPage,
      group: t('groupIcons'),
      id: 'names',
      label: t('pageNames'),
      words: [t('keywordsNames'), t('kindFiles'), t('kindFolders'), t('kindLanguages')],
    },
    {
      content: () => [warning(state.active, 'inactive'), layersSection(), byNameSection(), previewSection()],
      group: t('groupIcons'),
      id: 'icons',
      label: t('pageIcons'),
      words: [t('keywordsIcons'), t('layers'), t('byName'), t('samples')],
    },
    {
      content: () => [warning(state.productActive, 'productInactive'), reloadBar('product'), productLayersSection(), productByNameSection(), productPreviewSection()],
      group: t('groupIcons'),
      id: 'product',
      label: t('pageProduct'),
      words: [t('keywordsProduct'), t('productLayers'), t('productByName')],
    },
  ];
  const PAGE_IDS = ['overview', 'general', 'accent', 'colors', 'files', 'names', 'icons', 'product'];
  if (!PAGE_IDS.includes(page)) page = 'overview';

  // The same text in any case and composition: a Korean word typed on a Mac (NFD) finds the one of the strings (NFC)
  const fold = (/** @type {string} */ text) => text.normalize('NFC').toLowerCase();
  let query = '';
  /** Whether a page has every word of the search, in its title, its group or its words */
  const matches = (/** @type {{ group?: string, label: string, words: string[] }} */ item) => {
    const text = fold([item.label, item.group || '', ...item.words].join(' '));
    return fold(query).split(/\s+/).filter(Boolean).every((word) => text.includes(word));
  };

  /** Show another page, from its top */
  const go = (/** @type {string} */ id) => {
    if (!PAGE_IDS.includes(id)) return;
    if (id !== page) {
      page = id;
      scroll = 0;
      window.scrollTo(0, 0);
    }
    saveState();
    render();
  };

  // The field of the search is made once: the page is drawn again on each state, and the field keeps its focus and text
  const search = h('input', {
    className: 'search',
    onInput: (/** @type {Event} */ event) => {
      query = /** @type {HTMLInputElement} */ (event.target).value;
      render();
    },
    onKeydown: (/** @type {KeyboardEvent} */ event) => {
      if (event.key === 'Enter') {
        const first = pages().find(matches);
        if (first) go(first.id);
      } else if (event.key === 'Escape' && query) {
        event.preventDefault();
        /** @type {HTMLInputElement} */ (event.target).value = '';
        query = '';
        render();
      }
    },
    spellcheck: false,
    type: 'search',
  });
  const navList = h('div', { className: 'nav-list' });
  const pageSelect = /** @type {HTMLSelectElement} */ (h('select', {
    className: 'page-select',
    onChange: (/** @type {Event} */ event) => go(/** @type {HTMLSelectElement} */ (event.target).value),
  }));
  const side = h('nav', { className: 'side' }, [search, navList]);
  const content = h('div', { className: 'content' });
  const layout = h('div', { className: 'layout' }, [side, h('div', { className: 'main' }, [pageSelect, content])]);

  /** The navigation: the pages a search finds, under their group */
  const renderNav = (/** @type {ReturnType<typeof pages>} */ list) => {
    search.setAttribute('placeholder', t('search'));
    search.setAttribute('aria-label', t('search'));
    side.setAttribute('aria-label', t('navigation'));
    pageSelect.setAttribute('aria-label', t('navigation'));

    const found = list.filter(matches);
    /** @type {Node[]} */
    const items = [];
    let group;
    for (const item of found) {
      if (item.group && item.group !== group) items.push(h('div', { className: 'nav-group', text: item.group }));
      group = item.group;
      items.push(
        h('button', {
          'aria-current': item.id === page ? 'page' : undefined,
          className: ['nav-item', item.group ? 'nested' : '', item.id === page ? 'selected' : ''].filter(Boolean).join(' '),
          onClick: () => go(item.id),
          text: item.label,
          type: 'button',
        }),
      );
    }
    if (found.length === 0) items.push(h('p', { className: 'empty', text: t('noResults') }));
    navList.replaceChildren(...items);

    // a narrow window has no room for the navigation: a list of the pages takes its place
    pageSelect.replaceChildren(
      ...list.map((item) => h('option', { selected: item.id === page, text: item.group ? `${item.group} › ${item.label}` : item.label, value: item.id })),
    );
  };

  const render = () => {
    const open = app.querySelector('details')?.open;
    const list = pages();
    const current = list.find((item) => item.id === page) || list[0];
    renderNav(list);

    const crumbs = h('div', { className: 'crumbs' }, [
      h('span', { text: 'Cool Theme Kit' }),
      ...(current.group ? [h('span', { className: 'separator', text: '›' }), h('span', { text: current.group })] : []),
      h('span', { className: 'separator', text: '›' }),
      h('span', { text: current.label }),
      h('span', { className: 'applying', text: t('applying') }),
    ]);
    const children = [crumbs, h('h1', { text: current.label }), ...current.content()];
    content.replaceChildren(...children.filter((child) => child !== undefined));
    if (layout.parentElement !== app) app.replaceChildren(layout);
    const details = app.querySelector('details');
    if (details && open) details.open = true;
  };

  /** @param {any[]} fonts */
  const loadFonts = (fonts) => {
    fontStyle.textContent = fonts
      .map((font) => `@font-face { font-family: "${font.family}"; src: ${font.src}; font-style: ${font.style}; font-weight: ${font.weight}; }`)
      .join('\n');
  };

  window.addEventListener('message', (event) => {
    // VS Code hands the messages of the extension to this page from the page's own origin (its webview host frame)
    if (event.origin !== window.origin) return;
    const message = event.data;
    if (message?.type === 'page' && PAGE_IDS.includes(message.page)) {
      // the page the window was opened on; a page loaded again keeps the one it had unless the panel is told otherwise
      if (page !== message.page) scroll = 0;
      page = message.page;
      saveState();
      if (state) render();
      return;
    }
    if (message?.type === 'icons') {
      if (typeof message.id === 'number' && message.id > iconsSince && message.icons) {
        Object.assign(drawn, message.icons);
        refreshNames();
      }
      return;
    }
    if (message?.type === 'chosenSvg') {
      if (message.id === svgId && typeof message.path === 'string') {
        editor.value = message.path;
        refreshNames();
      }
      return;
    }
    if (message?.type === 'iconPreview') {
      // an answer to an earlier draft is not shown
      if (message.id === previewId) {
        lookPreview = message.preview;
        refreshLook();
      }
      return;
    }
    if (message?.type !== 'state') return;
    state = message.state;
    pruneDraft();
    // the icons may look different with these settings
    stale = { ...stale, ...drawn };
    drawn = {};
    asked.clear();
    iconsSince = iconsId;
    clearTimeout(pendingTimer);
    document.body.classList.remove('pending');
    loadFonts(state.fonts);
    render();
    if (restoreScroll) {
      // the first state of a page loaded again: back to where the user was, once the content has its height
      restoreScroll = false;
      requestAnimationFrame(() => window.scrollTo(0, scroll));
    }
  });

  send({ type: 'ready' });
})();

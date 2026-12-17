// Bulk-action bar of the Designs screen. The logic lives in bulk.js; this file handles display and selection.
import {t} from './i18n.js';
import {
  snapshot,
  restore,
  applyWidth,
  applyQuantity,
  applyRotation,
  selectProblemEntries,
  sourcesNeedingCutout,
  UndoStack,
  MAX_WIDTH,
  MAX_QTY
} from './bulk.js';
import {fmt, inch, parseNum} from './units.js';
import {planVariants, VARIANT_SIZES} from './variants.js';

const $ = id => document.getElementById(id);

const PANEL_WIDTH = 'w';
const PANEL_QUANTITY = 'q';
const MIN_WIDTH_IN = 0.25;
const WIDTH_STEP_IN = 0.1;
const BULK_BUTTONS = ['bulkWidth', 'bulkQuantity', 'bulkRotate', 'bulkCutout', 'bulkDelete'];

/** Selection mode, the "same width / quantity" panel, bulk actions and the variants panel, with one undo stack. */
class BulkBar {
  /**
   * @param api {entries(), problemsOf(entry), removeEntries(list) -> undo function, cutout(source, signal),
   *   restoreBackground(source), createVariants(plan) -> undo function, refreshAll(), later(), toast, buzz, progress}
   */
  constructor(api) {
    this.api = api;
    this.ids = new Set();
    this.undoStack = new UndoStack();
    this.active = false;
    this.panel = null;
    this.panelSnapshot = null;
    this.variantChoices = new Set(VARIANT_SIZES);
  }

  selectedList() {
    return this.api.entries().filter(e => this.ids.has(e.id));
  }

  /** Redraws the counter, the enabled state of the buttons and the picked items. */
  render() {
    const all = this.api.entries(),
      undoSize = this.undoStack.size;
    for (const id of [...this.ids]) if (!all.some(e => e.id === id)) this.ids.delete(id);
    const n = this.ids.size;
    for (const li of document.querySelectorAll('#list .item')) {
      li.classList.toggle('picked', this.ids.has(+li.dataset.id));
    }
    $('bulkCount').textContent = t('count.selected', {count: n});
    for (const id of BULK_BUTTONS) $(id).disabled = !n;
    $('bulkVariants').disabled = !all.length;
    $('bulkUndo').disabled = !undoSize;
    $('bulkUndo').textContent = undoSize
      ? t('bulk.undoLast', {last: this.undoStack.last()})
      : t('common.undo');
    $('selrow').hidden = !all.length && !this.active;
  }

  setMode(on) {
    this.active = on;
    document.body.classList.toggle('selecting', on);
    $('bulkBar').hidden = !on;
    $('selmode').setAttribute('aria-pressed', String(on));
    $('selmode').textContent = on ? t('bulk.endSelection') : t('bulk.select');
    if (!on) {
      this.ids.clear();
      this.closePanel();
    }
    this.render();
  }

  /** Records an undoable batch, buzzes and shows a toast with an undo button. */
  completed(name, undoRemoval) {
    this.undoStack.push(name, undoRemoval);
    this.api.buzz();
    this.render();
    this.api.toast(name, {
      label: t('common.undo'),
      run: async () => {
        await this.undoStack.undo();
        this.render();
      }
    });
  }

  closePanel() {
    this.panel = null;
    this.panelSnapshot = null;
    $('bulkPanel').hidden = true;
    $('varpanel').hidden = true;
  }

  /** Re-lays out the list and the sheet after the entries were changed. */
  relayout() {
    this.api.refreshAll();
    this.api.later();
  }

  /* ---- selection ---- */

  selectAll() {
    for (const e of this.api.entries()) this.ids.add(e.id);
    this.render();
  }

  selectNone() {
    this.ids.clear();
    this.render();
  }

  selectProblems() {
    const problems = selectProblemEntries(this.api.entries(), this.api.problemsOf);
    this.ids = new Set(problems);
    this.render();
    this.api.toast(
      problems.size ? t('count.designsToFixSelected', {count: problems.size}) : t('bulk.noProblems')
    );
  }

  toggleItem(ev) {
    if (!this.active) return;
    const li = ev.target.closest('.item');
    if (!li) return;
    const id = +li.dataset.id;
    if (this.ids.has(id)) this.ids.delete(id);
    else this.ids.add(id);
    this.api.buzz(6);
    this.render();
  }

  /* ---- "same width" / "same quantity" panel: everything applies at once, one "Undo" for the series ---- */

  openPanel(type) {
    if (!this.ids.size) return;
    this.panel = type;
    this.panelSnapshot = null;
    const first = this.selectedList()[0];
    $('bulkPanelLabel').textContent = type === PANEL_WIDTH ? t('bulk.widthIn') : t('bulk.quantity');
    $('bulkValue').value = type === PANEL_WIDTH ? fmt(first.widthIn) : String(first.qty);
    $('bulkPanel').hidden = false;
  }

  /** Applies a value to the selection; the first change of a series takes the snapshot the undo restores. */
  applyBatch(value) {
    if (!this.panel || !this.ids.size) return;
    const all = this.api.entries();
    if (!this.panelSnapshot) {
      const snap = snapshot(all);
      this.panelSnapshot = snap;
      const name = this.panel === PANEL_WIDTH ? t('bulk.sameWidth') : t('bulk.sameQuantity');
      this.undoStack.push(name, () => {
        restore(all, snap);
        this.relayout();
      });
    }
    const changed =
      this.panel === PANEL_WIDTH ? applyWidth(all, this.ids, value) : applyQuantity(all, this.ids, value);
    if (changed) {
      this.relayout();
      this.render();
    }
  }

  currentValue() {
    const [first] = this.selectedList();
    if (!first) return 0;
    return this.panel === PANEL_WIDTH ? first.widthIn : first.qty;
  }

  /** The - / + buttons: +-0.1 in for the width, +-1 for the quantity, within the allowed range. */
  stepBy(direction) {
    const isWidth = this.panel === PANEL_WIDTH,
      next = this.currentValue() + direction * (isWidth ? WIDTH_STEP_IN : 1),
      value = isWidth
        ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH_IN, next))
        : Math.min(MAX_QTY, Math.max(0, next));
    this.applyBatch(value);
    $('bulkValue').value = isWidth ? fmt(Math.round(value * 100) / 100) : String(Math.round(value));
  }

  /* ---- actions ---- */

  rotate() {
    if (!this.ids.size) return;
    this.closePanel();
    const all = this.api.entries(),
      snap = snapshot(all),
      rotated = applyRotation(all, this.ids);
    this.relayout();
    this.completed(rotated ? t('bulk.rotationOn') : t('bulk.rotationOff'), () => {
      restore(all, snap);
      this.relayout();
    });
  }

  remove() {
    const list = this.selectedList();
    if (!list.length) return;
    this.closePanel();
    const undoRemoval = this.api.removeEntries(list);
    this.ids.clear();
    this.completed(t('count.designsRemoved', {count: list.length}), undoRemoval);
  }

  /** Cuts out the background of every selected image that still has one. Cancelling keeps the finished ones. */
  async cutout() {
    const sources = sourcesNeedingCutout(this.api.entries(), this.ids);
    this.closePanel();
    if (!sources.length) {
      this.api.toast(t('bulk.nothingToCut'));
      return;
    }
    $('bulkCutout').disabled = true;
    try {
      const finished = await this.api.progress(
        t('editor.cutout'),
        async ({signal, update}) => {
          for (const [i, source] of sources.entries()) {
            update(undefined, i);
            await this.api.cutout(source, signal);
          }
          return true;
        },
        {total: sources.length}
      );
      if (finished) {
        this.completed(t('count.imagesCutOut', {count: sources.length}), async () => {
          for (const source of sources) await this.api.restoreBackground(source);
          this.relayout();
        });
      }
    } catch (e) {
      this.api.toast(t('editor.cutoutFailed', {e: (e && e.message) || e}));
    }
    $('bulkCutout').disabled = false;
    this.relayout();
    this.render();
  }

  /* ---- variants: the same images in other sizes (all designs when nothing is selected) ---- */

  buildVariantChips() {
    for (const size of VARIANT_SIZES) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip on';
      chip.textContent = inch(size);
      chip.setAttribute('aria-pressed', 'true');
      chip.addEventListener('click', () => {
        if (this.variantChoices.has(size)) this.variantChoices.delete(size);
        else this.variantChoices.add(size);
        chip.setAttribute('aria-pressed', String(this.variantChoices.has(size)));
        chip.classList.toggle('on', this.variantChoices.has(size));
      });
      $('varchips').append(chip);
    }
  }

  toggleVariantPanel() {
    const wasHidden = $('varpanel').hidden;
    this.closePanel();
    $('varpanel').hidden = !wasHidden;
  }

  createVariants() {
    const all = this.api.entries(),
      base = this.ids.size ? this.ids : new Set(all.map(e => e.id)),
      plan = planVariants(all, base, [...this.variantChoices]);
    if (!plan.length) {
      this.api.toast(this.variantChoices.size ? t('bulk.sizesExist') : t('bulk.pickOneSize'));
      return;
    }
    const undoRemoval = this.api.createVariants(plan),
      lowDpi = plan.filter(p => p.lowDpi).length;
    $('varpanel').hidden = true;
    this.completed(
      t('count.variantsCreated', {count: plan.length}) +
        (lowDpi ? ' · ' + t('bulk.variantsUnder200', {count: lowDpi}) : ''),
      undoRemoval
    );
  }

  async undo() {
    const n = await this.undoStack.undo();
    if (n) {
      this.api.buzz();
      this.api.toast(t('bulk.cancelled', {n}));
    }
    this.render();
  }

  /** Connects the DOM controls. */
  bind() {
    const on = (id, handler) => $(id).addEventListener('click', handler);
    on('selmode', () => this.setMode(!this.active));
    on('bulkDone', () => this.setMode(false));
    on('bulkAll', () => this.selectAll());
    on('bulkNone', () => this.selectNone());
    on('bulkProblems', () => this.selectProblems());
    $('list').addEventListener('click', ev => this.toggleItem(ev));
    on('bulkWidth', () => this.openPanel(PANEL_WIDTH));
    on('bulkQuantity', () => this.openPanel(PANEL_QUANTITY));
    on('bulkMinus', () => {
      this.stepBy(-1);
      this.api.buzz(6);
    });
    on('bulkPlus', () => {
      this.stepBy(1);
      this.api.buzz(6);
    });
    $('bulkValue').addEventListener('input', () => {
      const value = parseNum($('bulkValue').value);
      if (Number.isFinite(value)) this.applyBatch(value);
    });
    on('bulkRotate', () => this.rotate());
    on('bulkDelete', () => this.remove());
    on('bulkCutout', () => this.cutout());
    on('bulkVariants', () => this.toggleVariantPanel());
    on('varcreate', () => this.createVariants());
    on('bulkUndo', () => this.undo());
    this.buildVariantChips();
    document.addEventListener('gsg:update', () => this.render());
  }
}

export function initBulk(api) {
  const bar = new BulkBar(api);
  bar.bind();
  bar.render();
  return {active: () => bar.active, render: () => bar.render()};
}

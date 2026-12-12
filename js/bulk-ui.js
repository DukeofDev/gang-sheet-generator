// Barre d'actions en lot de l'écran Designs. La logique est dans lot.js ; ici, l'affichage et la sélection.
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

/** api : {entries(), problemesDe(e), refreshAll(), later(), retirerPlusieurs(list) → fonction qui annule, detourer(src), retablirFond(src), toast, buzz} */
export function initLot(api) {
  const ids = new Set(),
    undoStack = new UndoStack();
  let active = false,
    panel = null,
    snapPanel = null;
  const selectedList = () => api.entries().filter(e => ids.has(e.id));
  const render = () => {
    const all = api.entries();
    for (const id of [...ids]) if (!all.some(e => e.id === id)) ids.delete(id);
    for (const li of document.querySelectorAll('#list .item'))
      li.classList.toggle('picked', ids.has(+li.dataset.id));
    const n = ids.size;
    $('bulkCount').textContent = t('count.selected', {count: n});
    for (const b of ['bulkWidth', 'bulkQuantity', 'bulkRotate', 'bulkCutout', 'bulkDelete'])
      $(b).disabled = !n;
    $('bulkVariants').disabled = !all.length;
    $('bulkUndo').disabled = !undoStack.size;
    $('bulkUndo').textContent = undoStack.size
      ? t('bulk.undoLast', {last: undoStack.last()})
      : t('common.undo');
    $('selrow').hidden = !all.length && !active;
  };
  const mode = v => {
    active = v;
    document.body.classList.toggle('selecting', v);
    $('bulkBar').hidden = !v;
    $('selmode').setAttribute('aria-pressed', String(v));
    $('selmode').textContent = v ? t('bulk.endSelection') : t('bulk.select');
    if (!v) {
      ids.clear();
      closePanel();
    }
    render();
  };
  const completed = (name, undoRemoval) => {
    undoStack.push(name, undoRemoval);
    api.buzz();
    render();
    api.toast(name, {
      label: t('common.undo'),
      run: async () => {
        await undoStack.undo();
        render();
      }
    });
  };
  const closePanel = () => {
    panel = null;
    snapPanel = null;
    $('bulkPanel').hidden = true;
    $('varpanel').hidden = true;
  };

  $('selmode').addEventListener('click', () => mode(!active));
  $('bulkDone').addEventListener('click', () => mode(false));
  $('bulkAll').addEventListener('click', () => {
    for (const e of api.entries()) ids.add(e.id);
    render();
  });
  $('bulkNone').addEventListener('click', () => {
    ids.clear();
    render();
  });
  $('bulkProblems').addEventListener('click', () => {
    const s = selectProblemEntries(api.entries(), api.problemsOf);
    ids.clear();
    for (const i of s) ids.add(i);
    render();
    api.toast(s.size ? t('count.designsToFixSelected', {count: s.size}) : t('bulk.noProblems'));
  });
  $('list').addEventListener('click', ev => {
    if (!active) return;
    const li = ev.target.closest('.item');
    if (!li) return;
    const id = +li.dataset.id;
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    api.buzz(6);
    render();
  });

  // Panneau « même largeur » / « même quantité » : tout s'applique tout de suite, un seul « Annuler » pour la série.
  const openPanel = type => {
    if (!ids.size) return;
    panel = type;
    snapPanel = null;
    const l = selectedList(),
      firstSelected = l[0];
    $('bulkPanelLabel').textContent = type === 'w' ? t('bulk.widthIn') : t('bulk.quantity');
    $('bulkValue').value = type === 'w' ? fmt(firstSelected.widthIn) : String(firstSelected.qty);
    $('bulkPanel').hidden = false;
  };
  const applyBatch = v => {
    if (!panel || !ids.size) return;
    const all = api.entries();
    if (!snapPanel) {
      const s = snapshot(all),
        name = panel === 'w' ? t('bulk.sameWidth') : t('bulk.sameQuantity');
      snapPanel = s;
      undoStack.push(name, () => {
        restore(all, s);
        api.refreshAll();
        api.later();
      });
    }
    const n = panel === 'w' ? applyWidth(all, ids, v) : applyQuantity(all, ids, v);
    if (n) {
      api.refreshAll();
      api.later();
      render();
    }
  };
  const currentValue = () => {
    const l = selectedList();
    if (!l.length) return 0;
    return panel === 'w' ? l[0].widthIn : l[0].qty;
  };
  const stepBy = d => {
    const n = currentValue() + d * (panel === 'w' ? 0.1 : 1),
      v = panel === 'w' ? Math.min(MAX_WIDTH, Math.max(0.25, n)) : Math.min(MAX_QTY, Math.max(0, n));
    applyBatch(v);
    $('bulkValue').value = panel === 'w' ? fmt(Math.round(v * 100) / 100) : String(Math.round(v));
  };
  $('bulkMinus').addEventListener('click', () => {
    stepBy(-1);
    api.buzz(6);
  });
  $('bulkPlus').addEventListener('click', () => {
    stepBy(1);
    api.buzz(6);
  });
  $('bulkValue').addEventListener('input', () => {
    const v = parseNum($('bulkValue').value);
    if (Number.isFinite(v)) applyBatch(v);
  });
  $('bulkWidth').addEventListener('click', () => openPanel('w'));
  $('bulkQuantity').addEventListener('click', () => openPanel('q'));
  $('bulkRotate').addEventListener('click', () => {
    if (!ids.size) return;
    closePanel();
    const all = api.entries(),
      s = snapshot(all),
      v = applyRotation(all, ids);
    api.refreshAll();
    api.later();
    completed(v ? t('bulk.rotationOn') : t('bulk.rotationOff'), () => {
      restore(all, s);
      api.refreshAll();
      api.later();
    });
  });
  $('bulkDelete').addEventListener('click', () => {
    const l = selectedList();
    if (!l.length) return;
    closePanel();
    const undoRemoval = api.removeEntries(l);
    ids.clear();
    completed(t('count.designsRemoved', {count: l.length}), undoRemoval);
  });
  $('bulkCutout').addEventListener('click', async () => {
    const src = sourcesNeedingCutout(api.entries(), ids);
    closePanel();
    if (!src.length) {
      api.toast(t('bulk.nothingToCut'));
      return;
    }
    $('bulkCutout').disabled = true;
    try {
      const finished = await api.progress(
        t('editor.cutout'),
        async ({signal, update}) => {
          let i = 0;
          for (const s of src) {
            update(undefined, i);
            await api.cutout(s, signal);
            i++;
          }
          return true;
        },
        {total: src.length}
      );
      if (!finished) {
        api.refreshAll();
        api.later();
        render();
        $('bulkCutout').disabled = false;
        return;
      } // annulé : les images déjà faites restent détourées
      completed(t('count.imagesCutOut', {count: src.length}), async () => {
        for (const s of src) await api.restoreBackground(s);
        api.refreshAll();
        api.later();
      });
    } catch (e) {
      api.toast(t('editor.cutoutFailed', {e: (e && e.message) || e}));
    }
    $('bulkCutout').disabled = false;
    api.refreshAll();
    api.later();
    render();
  });
  // Variantes : mêmes images, autres tailles. Sans sélection, on part de tous les designs.
  const variantChoices = new Set(VARIANT_SIZES);
  for (const size of VARIANT_SIZES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = inch(size);
    b.setAttribute('aria-pressed', 'true');
    b.addEventListener('click', () => {
      if (variantChoices.has(size)) variantChoices.delete(size);
      else variantChoices.add(size);
      b.setAttribute('aria-pressed', String(variantChoices.has(size)));
      b.classList.toggle('on', variantChoices.has(size));
    });
    b.classList.add('on');
    $('varchips').append(b);
  }
  $('bulkVariants').addEventListener('click', () => {
    const v = $('varpanel').hidden;
    closePanel();
    $('varpanel').hidden = !v;
  });
  $('varcreate').addEventListener('click', () => {
    const all = api.entries(),
      base = ids.size ? ids : new Set(all.map(e => e.id)),
      plan = planVariants(all, base, [...variantChoices]);
    if (!plan.length) {
      api.toast(variantChoices.size ? t('bulk.sizesExist') : t('bulk.pickOneSize'));
      return;
    }
    const undoRemoval = api.createVariants(plan),
      bottom = plan.filter(p => p.lowDpi).length;
    $('varpanel').hidden = true;
    completed(
      t('count.variantsCreated', {count: plan.length}) +
        (bottom ? ' · ' + t('bulk.variantsUnder200', {count: bottom}) : ''),
      undoRemoval
    );
  });
  $('bulkUndo').addEventListener('click', async () => {
    const n = await undoStack.undo();
    if (n) {
      api.buzz();
      api.toast(t('bulk.cancelled', {n}));
    }
    render();
  });
  document.addEventListener('gsg:update', render);
  render();
  return {active: () => active, render};
}

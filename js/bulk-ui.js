// Barre d'actions en lot de l'écran Designs. La logique est dans lot.js ; ici, l'affichage et la sélection.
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
import {fmt, parseNum} from './units.js';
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
    $('lotcount').textContent = n + (n > 1 ? ' choisis' : ' choisi');
    for (const b of ['lotw', 'lotq', 'lotrot', 'lotdet', 'lotdel']) $(b).disabled = !n;
    $('lotvar').disabled = !all.length;
    $('lotundo').disabled = !undoStack.size;
    $('lotundo').textContent = undoStack.size ? 'Annuler : ' + undoStack.last() : 'Annuler';
    $('selrow').hidden = !all.length && !active;
  };
  const mode = v => {
    active = v;
    document.body.classList.toggle('selecting', v);
    $('lotbar').hidden = !v;
    $('selmode').setAttribute('aria-pressed', String(v));
    $('selmode').textContent = v ? 'Terminer la sélection' : 'Sélectionner';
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
      label: 'Annuler',
      run: async () => {
        await undoStack.undo();
        render();
      }
    });
  };
  const closePanel = () => {
    panel = null;
    snapPanel = null;
    $('lotpanel').hidden = true;
    $('varpanel').hidden = true;
  };

  $('selmode').addEventListener('click', () => mode(!active));
  $('lotdone').addEventListener('click', () => mode(false));
  $('lotall').addEventListener('click', () => {
    for (const e of api.entries()) ids.add(e.id);
    render();
  });
  $('lotnone').addEventListener('click', () => {
    ids.clear();
    render();
  });
  $('lotprob').addEventListener('click', () => {
    const s = selectProblemEntries(api.entries(), api.problemsOf);
    ids.clear();
    for (const i of s) ids.add(i);
    render();
    api.toast(
      s.size
        ? s.size + (s.size > 1 ? ' designs à corriger sélectionnés' : ' design à corriger sélectionné')
        : 'Aucun problème à corriger'
    );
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
    $('lotpl').textContent = type === 'w' ? 'Largeur (po)' : 'Quantité';
    $('lotv').value = type === 'w' ? fmt(firstSelected.widthIn) : String(firstSelected.qty);
    $('lotpanel').hidden = false;
  };
  const applyBatch = v => {
    if (!panel || !ids.size) return;
    const all = api.entries();
    if (!snapPanel) {
      const s = snapshot(all),
        name = panel === 'w' ? 'Même largeur' : 'Même quantité';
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
    return l.length ? (panel === 'w' ? l[0].widthIn : l[0].qty) : 0;
  };
  const stepBy = d => {
    const n = currentValue() + d * (panel === 'w' ? 0.1 : 1),
      v = panel === 'w' ? Math.min(MAX_WIDTH, Math.max(0.25, n)) : Math.min(MAX_QTY, Math.max(0, n));
    applyBatch(v);
    $('lotv').value = panel === 'w' ? fmt(Math.round(v * 100) / 100) : String(Math.round(v));
  };
  $('lotm').addEventListener('click', () => {
    stepBy(-1);
    api.buzz(6);
  });
  $('lotp').addEventListener('click', () => {
    stepBy(1);
    api.buzz(6);
  });
  $('lotv').addEventListener('input', () => {
    const v = parseNum($('lotv').value);
    if (Number.isFinite(v)) applyBatch(v);
  });
  $('lotw').addEventListener('click', () => openPanel('w'));
  $('lotq').addEventListener('click', () => openPanel('q'));
  $('lotrot').addEventListener('click', () => {
    if (!ids.size) return;
    closePanel();
    const all = api.entries(),
      s = snapshot(all),
      v = applyRotation(all, ids);
    api.refreshAll();
    api.later();
    completed(v ? 'Rotation 90° activée' : 'Rotation 90° coupée', () => {
      restore(all, s);
      api.refreshAll();
      api.later();
    });
  });
  $('lotdel').addEventListener('click', () => {
    const l = selectedList();
    if (!l.length) return;
    closePanel();
    const undoRemoval = api.removeEntries(l);
    ids.clear();
    completed(l.length + (l.length > 1 ? ' designs retirés' : ' design retiré'), undoRemoval);
  });
  $('lotdet').addEventListener('click', async () => {
    const src = sourcesNeedingCutout(api.entries(), ids);
    closePanel();
    if (!src.length) {
      api.toast('Rien à détourer : les fonds sont déjà prêts');
      return;
    }
    $('lotdet').disabled = true;
    try {
      const finished = await api.progress(
        'Détourage',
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
        $('lotdet').disabled = false;
        return;
      } // annulé : les images déjà faites restent détourées
      completed(src.length + (src.length > 1 ? ' images détourées' : ' image détourée'), async () => {
        for (const s of src) await api.restoreBackground(s);
        api.refreshAll();
        api.later();
      });
    } catch (e) {
      api.toast('Détourage impossible : ' + ((e && e.message) || e));
    }
    $('lotdet').disabled = false;
    api.refreshAll();
    api.later();
    render();
  });
  // Variantes : mêmes images, autres tailles. Sans sélection, on part de tous les designs.
  const variantChoices = new Set(VARIANT_SIZES);
  for (const t of VARIANT_SIZES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = fmt(t) + ' po';
    b.setAttribute('aria-pressed', 'true');
    b.addEventListener('click', () => {
      if (variantChoices.has(t)) variantChoices.delete(t);
      else variantChoices.add(t);
      b.setAttribute('aria-pressed', String(variantChoices.has(t)));
      b.classList.toggle('on', variantChoices.has(t));
    });
    b.classList.add('on');
    $('varchips').append(b);
  }
  $('lotvar').addEventListener('click', () => {
    const v = $('varpanel').hidden;
    closePanel();
    $('varpanel').hidden = !v;
  });
  $('varcreate').addEventListener('click', () => {
    const all = api.entries(),
      base = ids.size ? ids : new Set(all.map(e => e.id)),
      plan = planVariants(all, base, [...variantChoices]);
    if (!plan.length) {
      api.toast(variantChoices.size ? 'Ces tailles existent déjà' : 'Choisis au moins une taille');
      return;
    }
    const undoRemoval = api.createVariants(plan),
      bottom = plan.filter(p => p.lowDpi).length;
    $('varpanel').hidden = true;
    completed(
      plan.length +
        (plan.length > 1 ? ' variantes créées' : ' variante créée') +
        (bottom ? ' · ' + bottom + ' sous 200 DPI' : ''),
      undoRemoval
    );
  });
  $('lotundo').addEventListener('click', async () => {
    const n = await undoStack.undo();
    if (n) {
      api.buzz();
      api.toast('Annulé : ' + n);
    }
    render();
  });
  document.addEventListener('gsg:update', render);
  render();
  return {active: () => active, render};
}

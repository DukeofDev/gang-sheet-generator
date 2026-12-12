// Barre d'actions en lot de l'écran Designs. La logique est dans lot.js ; ici, l'affichage et la sélection.
import {
  instantane,
  restaurer,
  appliquerLargeur,
  appliquerQuantite,
  appliquerRotation,
  selectionnerProblemes,
  sourcesADetourer,
  PileAnnuler,
  LARGEUR_MAX,
  QTE_MAX
} from './lot.js';
import {fmt, parseNum} from './units.js';
import {planVariantes, TAILLES_VARIANTES} from './variantes.js';

const $ = id => document.getElementById(id);

/** api : {entries(), problemesDe(e), refreshAll(), later(), retirerPlusieurs(list) → fonction qui annule, detourer(src), retablirFond(src), toast, buzz} */
export function initLot(api) {
  const ids = new Set(),
    pile = new PileAnnuler();
  let actif = false,
    panneau = null,
    snapPanneau = null;
  const liste = () => api.entries().filter(e => ids.has(e.id));
  const rendre = () => {
    const all = api.entries();
    for (const id of [...ids]) if (!all.some(e => e.id === id)) ids.delete(id);
    for (const li of document.querySelectorAll('#list .item'))
      li.classList.toggle('picked', ids.has(+li.dataset.id));
    const n = ids.size;
    $('lotcount').textContent = n + (n > 1 ? ' choisis' : ' choisi');
    for (const b of ['lotw', 'lotq', 'lotrot', 'lotdet', 'lotdel']) $(b).disabled = !n;
    $('lotvar').disabled = !all.length;
    $('lotundo').disabled = !pile.taille;
    $('lotundo').textContent = pile.taille ? 'Annuler : ' + pile.dernier() : 'Annuler';
    $('selrow').hidden = !all.length && !actif;
  };
  const mode = v => {
    actif = v;
    document.body.classList.toggle('selecting', v);
    $('lotbar').hidden = !v;
    $('selmode').setAttribute('aria-pressed', String(v));
    $('selmode').textContent = v ? 'Terminer la sélection' : 'Sélectionner';
    if (!v) {
      ids.clear();
      fermerPanneau();
    }
    rendre();
  };
  const fait = (nom, defaire) => {
    pile.empiler(nom, defaire);
    api.buzz();
    rendre();
    api.toast(nom, {
      label: 'Annuler',
      run: async () => {
        await pile.annuler();
        rendre();
      }
    });
  };
  const fermerPanneau = () => {
    panneau = null;
    snapPanneau = null;
    $('lotpanel').hidden = true;
    $('varpanel').hidden = true;
  };

  $('selmode').addEventListener('click', () => mode(!actif));
  $('lotdone').addEventListener('click', () => mode(false));
  $('lotall').addEventListener('click', () => {
    for (const e of api.entries()) ids.add(e.id);
    rendre();
  });
  $('lotnone').addEventListener('click', () => {
    ids.clear();
    rendre();
  });
  $('lotprob').addEventListener('click', () => {
    const s = selectionnerProblemes(api.entries(), api.problemesDe);
    ids.clear();
    for (const i of s) ids.add(i);
    rendre();
    api.toast(
      s.size
        ? s.size + (s.size > 1 ? ' designs à corriger sélectionnés' : ' design à corriger sélectionné')
        : 'Aucun problème à corriger'
    );
  });
  $('list').addEventListener('click', ev => {
    if (!actif) return;
    const li = ev.target.closest('.item');
    if (!li) return;
    const id = +li.dataset.id;
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    api.buzz(6);
    rendre();
  });

  // Panneau « même largeur » / « même quantité » : tout s'applique tout de suite, un seul « Annuler » pour la série.
  const ouvrir = type => {
    if (!ids.size) return;
    panneau = type;
    snapPanneau = null;
    const l = liste(),
      un = l[0];
    $('lotpl').textContent = type === 'w' ? 'Largeur (po)' : 'Quantité';
    $('lotv').value = type === 'w' ? fmt(un.widthIn) : String(un.qty);
    $('lotpanel').hidden = false;
  };
  const appliquer = v => {
    if (!panneau || !ids.size) return;
    const tous = api.entries();
    if (!snapPanneau) {
      const s = instantane(tous),
        nom = panneau === 'w' ? 'Même largeur' : 'Même quantité';
      snapPanneau = s;
      pile.empiler(nom, () => {
        restaurer(tous, s);
        api.refreshAll();
        api.later();
      });
    }
    const n = panneau === 'w' ? appliquerLargeur(tous, ids, v) : appliquerQuantite(tous, ids, v);
    if (n) {
      api.refreshAll();
      api.later();
      rendre();
    }
  };
  const valeur = () => {
    const l = liste();
    return l.length ? (panneau === 'w' ? l[0].widthIn : l[0].qty) : 0;
  };
  const pas = d => {
    const n = valeur() + d * (panneau === 'w' ? 0.1 : 1),
      v = panneau === 'w' ? Math.min(LARGEUR_MAX, Math.max(0.25, n)) : Math.min(QTE_MAX, Math.max(0, n));
    appliquer(v);
    $('lotv').value = panneau === 'w' ? fmt(Math.round(v * 100) / 100) : String(Math.round(v));
  };
  $('lotm').addEventListener('click', () => {
    pas(-1);
    api.buzz(6);
  });
  $('lotp').addEventListener('click', () => {
    pas(1);
    api.buzz(6);
  });
  $('lotv').addEventListener('input', () => {
    const v = parseNum($('lotv').value);
    if (Number.isFinite(v)) appliquer(v);
  });
  $('lotw').addEventListener('click', () => ouvrir('w'));
  $('lotq').addEventListener('click', () => ouvrir('q'));
  $('lotrot').addEventListener('click', () => {
    if (!ids.size) return;
    fermerPanneau();
    const tous = api.entries(),
      s = instantane(tous),
      v = appliquerRotation(tous, ids);
    api.refreshAll();
    api.later();
    fait(v ? 'Rotation 90° activée' : 'Rotation 90° coupée', () => {
      restaurer(tous, s);
      api.refreshAll();
      api.later();
    });
  });
  $('lotdel').addEventListener('click', () => {
    const l = liste();
    if (!l.length) return;
    fermerPanneau();
    const defaire = api.retirerPlusieurs(l);
    ids.clear();
    fait(l.length + (l.length > 1 ? ' designs retirés' : ' design retiré'), defaire);
  });
  $('lotdet').addEventListener('click', async () => {
    const src = sourcesADetourer(api.entries(), ids);
    fermerPanneau();
    if (!src.length) {
      api.toast('Rien à détourer : les fonds sont déjà prêts');
      return;
    }
    $('lotdet').disabled = true;
    try {
      const fini = await api.progres(
        'Détourage',
        async ({signal, maj}) => {
          let i = 0;
          for (const s of src) {
            maj(undefined, i);
            await api.detourer(s, signal);
            i++;
          }
          return true;
        },
        {total: src.length}
      );
      if (!fini) {
        api.refreshAll();
        api.later();
        rendre();
        $('lotdet').disabled = false;
        return;
      } // annulé : les images déjà faites restent détourées
      fait(src.length + (src.length > 1 ? ' images détourées' : ' image détourée'), async () => {
        for (const s of src) await api.retablirFond(s);
        api.refreshAll();
        api.later();
      });
    } catch (e) {
      api.toast('Détourage impossible : ' + ((e && e.message) || e));
    }
    $('lotdet').disabled = false;
    api.refreshAll();
    api.later();
    rendre();
  });
  // Variantes : mêmes images, autres tailles. Sans sélection, on part de tous les designs.
  const choixVar = new Set(TAILLES_VARIANTES);
  for (const t of TAILLES_VARIANTES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = fmt(t) + ' po';
    b.setAttribute('aria-pressed', 'true');
    b.addEventListener('click', () => {
      if (choixVar.has(t)) choixVar.delete(t);
      else choixVar.add(t);
      b.setAttribute('aria-pressed', String(choixVar.has(t)));
      b.classList.toggle('on', choixVar.has(t));
    });
    b.classList.add('on');
    $('varchips').append(b);
  }
  $('lotvar').addEventListener('click', () => {
    const v = $('varpanel').hidden;
    fermerPanneau();
    $('varpanel').hidden = !v;
  });
  $('varcreate').addEventListener('click', () => {
    const tous = api.entries(),
      base = ids.size ? ids : new Set(tous.map(e => e.id)),
      plan = planVariantes(tous, base, [...choixVar]);
    if (!plan.length) {
      api.toast(choixVar.size ? 'Ces tailles existent déjà' : 'Choisis au moins une taille');
      return;
    }
    const defaire = api.creerVariantes(plan),
      bas = plan.filter(p => p.dpiBas).length;
    $('varpanel').hidden = true;
    fait(
      plan.length +
        (plan.length > 1 ? ' variantes créées' : ' variante créée') +
        (bas ? ' · ' + bas + ' sous 200 DPI' : ''),
      defaire
    );
  });
  $('lotundo').addEventListener('click', async () => {
    const n = await pile.annuler();
    if (n) {
      api.buzz();
      api.toast('Annulé : ' + n);
    }
    rendre();
  });
  document.addEventListener('gsg:update', rendre);
  rendre();
  return {actif: () => actif, rendre};
}

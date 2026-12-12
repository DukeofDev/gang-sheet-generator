// Carte « Recettes » de l'écran Pack. La logique est dans recettes.js ; ici, seulement l'affichage.
import {tousLesChoix, enregistrerRecette, supprimerRecette, recetteDepuisReglages} from './recettes.js';
import {fmt} from './units.js';

const $ = id => document.getElementById(id);
const stockage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

/** api : {appliquer(recette), reglagesActuels(), largeurPourTous(po), toast(msg), buzz()} */
export function initRecettes(api) {
  let actuelle = null;
  const rendre = () => {
    const box = $('reclist');
    box.textContent = '';
    for (const r of tousLesChoix(stockage)) {
      const w = document.createElement('span');
      w.className = 'recchip';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = r.label;
      b.title = r.description;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(actuelle === r.id));
      b.addEventListener('click', () => {
        actuelle = r.id;
        api.appliquer(r);
        api.buzz();
        api.toast('Recette « ' + r.label + ' » appliquée');
        $('rechint').textContent = r.description;
        rendre();
        tailles(r);
      });
      w.append(b);
      if (r.perso) {
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'chip x';
        x.textContent = '✕';
        x.setAttribute('aria-label', 'Supprimer la recette ' + r.label);
        x.addEventListener('click', () => {
          supprimerRecette(stockage, r.id);
          if (actuelle === r.id) {
            actuelle = null;
            $('sizesRow').hidden = true;
          }
          api.toast('Recette « ' + r.label + ' » supprimée');
          rendre();
        });
        w.append(x);
      }
      box.append(w);
    }
  };
  const tailles = r => {
    const box = $('sizechips');
    box.textContent = '';
    $('sizesRow').hidden = !r.tailles.length;
    for (const t of r.tailles) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = fmt(t) + ' po';
      b.addEventListener('click', () => {
        const n = api.largeurPourTous(t);
        api.buzz();
        api.toast(
          n
            ? fmt(t) + ' po appliqué à ' + n + (n > 1 ? ' designs' : ' design')
            : "Importe des designs d'abord"
        );
      });
      box.append(b);
    }
  };
  $('recsave').addEventListener('click', () => {
    try {
      const base = api.reglagesActuels(),
        tail = ((actuelle && tousLesChoix(stockage).find(r => r.id === actuelle)) || {}).tailles || [2, 3, 4];
      const r = recetteDepuisReglages({...base, nom: $('recname').value, tailles: tail});
      enregistrerRecette(stockage, r);
      actuelle = r.id;
      $('recname').value = '';
      api.buzz();
      api.toast('Recette « ' + r.label + ' » enregistrée');
      rendre();
      tailles(r);
    } catch (e) {
      api.toast(e.message);
    }
  });
  rendre();
}

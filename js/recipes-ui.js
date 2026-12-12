// Carte « Recettes » de l'écran Pack. La logique est dans recettes.js ; ici, seulement l'affichage.
import {allRecipeChoices, saveRecipe, deleteRecipe, recipeFromSettings} from './recipes.js';
import {fmt} from './units.js';

const $ = id => document.getElementById(id);
const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

/** api : {appliquer(recette), reglagesActuels(), largeurPourTous(po), toast(msg), buzz()} */
export function initRecipes(api) {
  let currentRecipe = null;
  const render = () => {
    const box = $('reclist');
    box.textContent = '';
    for (const r of allRecipeChoices(storage)) {
      const w = document.createElement('span');
      w.className = 'recchip';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = r.label;
      b.title = r.description;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(currentRecipe === r.id));
      b.addEventListener('click', () => {
        currentRecipe = r.id;
        api.applyBatch(r);
        api.buzz();
        api.toast('Recette « ' + r.label + ' » appliquée');
        $('rechint').textContent = r.description;
        render();
        sizes(r);
      });
      w.append(b);
      if (r.custom) {
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'chip x';
        x.textContent = '✕';
        x.setAttribute('aria-label', 'Supprimer la recette ' + r.label);
        x.addEventListener('click', () => {
          deleteRecipe(storage, r.id);
          if (currentRecipe === r.id) {
            currentRecipe = null;
            $('sizesRow').hidden = true;
          }
          api.toast('Recette « ' + r.label + ' » supprimée');
          render();
        });
        w.append(x);
      }
      box.append(w);
    }
  };
  const sizes = r => {
    const box = $('sizechips');
    box.textContent = '';
    $('sizesRow').hidden = !r.sizes.length;
    for (const t of r.sizes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = fmt(t) + ' po';
      b.addEventListener('click', () => {
        const n = api.widthForAll(t);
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
      const base = api.currentSettings(),
        tail = ((currentRecipe && allRecipeChoices(storage).find(r => r.id === currentRecipe)) || {})
          .sizes || [2, 3, 4];
      const r = recipeFromSettings({...base, name: $('recname').value, sizes: tail});
      saveRecipe(storage, r);
      currentRecipe = r.id;
      $('recname').value = '';
      api.buzz();
      api.toast('Recette « ' + r.label + ' » enregistrée');
      render();
      sizes(r);
    } catch (e) {
      api.toast(e.message);
    }
  });
  render();
}

// "Recipes" card of the Pack screen. The logic lives in recipes.js; this file only handles display.
import {t} from './i18n.js';
import {allRecipeChoices, saveRecipe, deleteRecipe, recipeFromSettings} from './recipes.js';
import {inch} from './units.js';

const $ = id => document.getElementById(id);
const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

/** A chip-style button. */
function chipButton(text, className = 'chip') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  return button;
}

/** The recipe chips, their size chips and the "save as recipe" form. */
class RecipePanel {
  /** @param api {applyBatch(recipe), currentSettings(), widthForAll(inches) -> number of designs, toast, buzz} */
  constructor(api) {
    this.api = api;
    this.currentRecipe = null;
  }

  /** The size chips of a recipe: each one sets that width on every design. */
  renderSizes(recipe) {
    const box = $('sizechips');
    box.textContent = '';
    $('sizesRow').hidden = !recipe.sizes.length;
    for (const size of recipe.sizes) {
      const chip = chipButton(inch(size));
      chip.addEventListener('click', () => {
        const count = this.api.widthForAll(size);
        this.api.buzz();
        this.api.toast(
          count
            ? t('recipe.widthApplied', {size: inch(size), designs: t('count.designs', {count})})
            : t('recipe.importDesignsFirst')
        );
      });
      box.append(chip);
    }
  }

  select(recipe) {
    this.currentRecipe = recipe.id;
    this.api.applyBatch(recipe);
    this.api.buzz();
    this.api.toast(t('recipe.applied', {label: recipe.label}));
    $('rechint').textContent = recipe.description;
    this.render();
    this.renderSizes(recipe);
  }

  remove(recipe) {
    deleteRecipe(storage, recipe.id);
    if (this.currentRecipe === recipe.id) {
      this.currentRecipe = null;
      $('sizesRow').hidden = true;
    }
    this.api.toast(t('recipe.deleted', {label: recipe.label}));
    this.render();
  }

  /** One recipe chip, with a delete button for the user's own recipes. */
  chip(recipe) {
    const wrapper = document.createElement('span'),
      chip = chipButton(recipe.label);
    wrapper.className = 'recchip';
    chip.title = recipe.description;
    chip.setAttribute('role', 'radio');
    chip.setAttribute('aria-checked', String(this.currentRecipe === recipe.id));
    chip.addEventListener('click', () => this.select(recipe));
    wrapper.append(chip);
    if (recipe.custom) {
      const remove = chipButton('✕', 'chip x');
      remove.setAttribute('aria-label', t('recipe.delete', {label: recipe.label}));
      remove.addEventListener('click', () => this.remove(recipe));
      wrapper.append(remove);
    }
    return wrapper;
  }

  render() {
    const box = $('reclist');
    box.textContent = '';
    for (const recipe of allRecipeChoices(storage)) box.append(this.chip(recipe));
  }

  /** Saves the current settings as a named recipe, keeping the size chips of the selected recipe. */
  saveCurrent() {
    try {
      const selected = this.currentRecipe && allRecipeChoices(storage).find(r => r.id === this.currentRecipe),
        sizes = (selected && selected.sizes) || [2, 3, 4],
        recipe = recipeFromSettings({...this.api.currentSettings(), name: $('recname').value, sizes});
      saveRecipe(storage, recipe);
      this.currentRecipe = recipe.id;
      $('recname').value = '';
      this.api.buzz();
      this.api.toast(t('recipe.saved', {label: recipe.label}));
      this.render();
      this.renderSizes(recipe);
    } catch (e) {
      this.api.toast(e.message);
    }
  }
}

export function initRecipes(api) {
  const panel = new RecipePanel(api);
  $('recsave').addEventListener('click', () => panel.saveCurrent());
  panel.render();
}

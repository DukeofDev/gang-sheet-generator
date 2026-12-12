# Générateur de gang sheet

Outil pour préparer des **gang sheets** (DTF et sublimation) : tu importes tes designs, il les détoure, les met à la bonne taille, les range sur des feuilles et exporte tout à **300 DPI**.

**Utiliser l'outil : https://dukeofdev.github.io/gang-sheet-generator/**

**Tes images restent sur ton appareil.** Tout le traitement (détourage, vectorisation, mise en page, exports) se fait dans ton navigateur. Rien n'est envoyé à un serveur, il n'y a ni compte ni clé d'API. Le projet en cours est enregistré dans le stockage du navigateur (IndexedDB), sur ton appareil seulement.

## Ce que l'outil fait

- **Importer** des PNG, JPG, WebP et SVG, plusieurs à la fois.
- **Plusieurs designs par feuille** : miniature, nom, largeur en pouces, quantité, dupliquer, retirer. Rotation de 90° automatique, désactivable par design. Marges et espace entre les designs respectés.
- **Pages automatiques** : si ça déborde, des pages s'ajoutent. Navigation entre les pages et pourcentage de remplissage.
- **DPI réel par design** : vert à 300 DPI et plus, orange de 200 à 299, rouge sous 200, avec la taille maximale conseillée.
- **Miroir horizontal** (sublimation), pour l'aperçu et tous les exports. Les fichiers prennent le suffixe `_miroir`.
- **Détourage** : retirer ou restaurer une zone d'un toucher, tolérance, contraction des bords, fond automatique, gomme et pinceau (doigt ou souris), bords adoucis de 0 à 2 px, annuler et rétablir.
- **Vectorisation SVG**, avec préréglages « Design plat / logo » et « Photo », simplification réglable, formes minuscules ignorées, et un avertissement quand le SVG est trop lourd (plus de 2 000 formes).
- **Formats de feuille** : 8,5×11, 8,5×14, 11×17, 13×19 (sublimation), 22×24 (DTF) ou dimensions personnalisées (1 à 60 po).
- **Exports** : PSD (un calque par design), PNG transparent, PDF à la taille exacte, et un **pack ZIP** complet (PNG individuels détourés, gang sheet par page en PNG, PSD et PDF) avec des noms réguliers comme `nom-du-pack_01_3po_300dpi.png` et `nom-du-pack_gangsheet-8.5x11_page1.png`.
- **Projet enregistré automatiquement** : à la réouverture, l'outil propose de reprendre. « Nouveau projet » repart de zéro après confirmation.
- **Installable** sur téléphone et ordinateur, et utilisable sans réseau une fois ouvert une première fois.

## Comment l'utiliser

1. Ouvre le lien ci-dessus, puis touche la zone « Glisse tes images ici… » et choisis tes images.
2. Pour chaque design, règle la **largeur en pouces** et la **quantité**. Surveille le badge DPI.
3. Au besoin, ouvre le **Sujet** pour détourer ou vectoriser.
4. Choisis la **feuille**, les marges et le miroir.
5. Donne un **nom de pack** et exporte (PSD, PNG, PDF, ou tout dans le ZIP).

Imprime à 100 %, sans « ajuster à la page ».

## Installer sur le téléphone

- **iPhone (Safari)** : bouton Partager, puis « Sur l'écran d'accueil ».
- **Android (Chrome)** : menu ⋮, puis « Installer l'application ».

## Tester

Il n'y a rien à installer, seulement Node.js 20 ou plus :

```
node --test
```

(ou `npm test`). Les tests couvrent la logique pure : conversions, rangement, DPI, miroir, détourage, historique, pinceau, vectorisation, encodeurs PNG/PSD/PDF/ZIP, sauvegarde du projet, et la cohérence du cache hors-ligne.

Pour essayer l'outil en local (le service worker demande `http://`, pas `file://`) :

```
python3 -m http.server 8000
```

puis ouvre http://localhost:8000.

## Mettre à jour

Le site est statique : aucun outil de compilation. GitHub Pages publie la branche `main`, à la racine.

1. Modifie les fichiers et lance `node --test`.
2. Change le numéro de version, **aux deux endroits** : `js/version.js` et la constante `VERSION` de `sw.js` (un test vérifie qu'ils sont identiques).
3. Si tu as ajouté un fichier, ajoute-le à la liste `FICHIERS` de `sw.js` (un test vérifie que tous les modules y sont).
4. `git commit` puis `git push` : la nouvelle version est en ligne en une ou deux minutes.

Le cache hors-ligne va toujours chercher le réseau en premier. Quand tu es en ligne, tu as donc la dernière version publiée, jamais une ancienne copie.

## Structure

```
index.html            page unique (interface en français)
css/style.css         styles
js/                   modules ES : la logique pure est séparée de l'interface (app.js)
js/vendor/            ImageTracer 1.2.6 (domaine public, Unlicense), minifié
tests/                tests node --test
sw.js                 service worker (cache hors-ligne prudent)
manifest.webmanifest  installation comme application
icons/                icônes
```

## Limites à connaître

- Un seul design peut aller jusqu'à environ 16 millions de pixels (à peu près 13 × 13 po à 300 DPI). Au-delà, l'outil le dit.
- Une feuille personnalisée est limitée à 1 à 60 po par côté et 1 500 po² de surface.
- Les très grandes feuilles (22 × 24 po) en PSD peuvent demander beaucoup de mémoire (testé sur ordinateur seulement) : si ton téléphone peine, utilise le PNG ou le PDF.
- Les SVG de photos peuvent devenir très lourds : utilise le préréglage « Photo » et surveille l'avertissement.

## Droits

Tous droits réservés (aucune licence n'est fournie). La bibliothèque ImageTracer incluse dans `js/vendor/` est dans le domaine public.

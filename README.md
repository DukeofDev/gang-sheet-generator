# Générateur de gang sheet

Outil pour préparer des **gang sheets** (DTF et sublimation) : tu importes tes designs, il les détoure, les met à la bonne taille, les range sur des feuilles et exporte tout à **300 DPI**.

**Utiliser l'outil : https://dukeofdev.github.io/gang-sheet-generator/**

**Tes images restent sur ton appareil.** Tout le traitement (détourage, vectorisation, mise en page, exports) se fait dans ton navigateur. Rien n'est envoyé à un serveur, il n'y a ni compte ni clé d'API. Le projet en cours est enregistré dans le stockage du navigateur (IndexedDB), sur ton appareil seulement.

## Ce que l'outil fait

L'interface est pensée pour le téléphone, au pouce, avec quatre onglets en bas : **Pack · Designs · Feuille · Export**. Tout se recalcule tout de suite : il n'y a pas de bouton « Générer ».

- **Importer en lot** (bouton +) : plusieurs images à la fois, glisser-déposer, **coller** une image, ou un **ZIP**. L'outil retire le vide autour des images, détecte et retire automatiquement un fond plein, nettoie les noms de fichiers, et repère les **doublons** exacts ou presque.
- **Formats mélangés** : PNG, JPG, WebP et SVG ensemble. Chaque design garde son format et ses proportions, avec un badge de format et, pour les images, son **DPI réel** (vert à 300 et plus, orange de 200 à 299, rouge sous 200). Un SVG affiche « Vectoriel » et n'a pas de DPI.
- **Largeur × hauteur** en pouces avec un **cadenas** : proportions liées, ou déliées pour étirer l'image (de ×0,2 à ×5). « Rétablir les proportions d'origine » en un tap. **Copies sur la feuille** et « Remplir la feuille ».
- **Recettes en un tap** : Pack Etsy sublimation, Gang sheet DTF, Stickers, Mug / tumbler, T-shirt. Chacune règle la feuille, le miroir, les marges, l'espace et les exports, et propose des tailles. Tu peux enregistrer tes propres recettes.
- **Actions en lot** : sélectionner plusieurs designs (tout, les problèmes, aucun), même largeur, même quantité, rotation, détourage automatique, retirer, **Annuler** global.
- **Variantes de tailles** : 2, 3 et 4 po d'un coup depuis la même image, sans rien réimporter.
- **« À corriger »** (écran Pack) : liste triée par gravité (DPI trop bas, fond à détourer, design vide ou trop grand, doublons) avec une action en un tap.
- **Pages automatiques**, rotation de 90° automatique, marges et espace respectés, % de remplissage, aperçu avec zoom au pincement, tuile touchée = éditeur.
- **Éditeur plein écran** : **Taille**, **Détourage** (tolérance, fond auto, pinceau effacer/restaurer, bord adouci, annuler/rétablir, maintenir pour voir l'avant/après) et **Format** (infos de la source, vectorisation SVG, téléchargement de l'image seule). Les originaux ne sont jamais modifiés.
- **Mode Sublimation ou DTF** : le miroir est activé en sublimation, et une grande feuille est proposée en DTF.
- **Formats de feuille** : 8,5×11, 8,5×14, 11×17, 13×19 (sublimation), 22×24 (DTF) ou dimensions personnalisées (1 à 60 po).
- **Export guidé** : une liste verte/rouge de contrôle (designs, fonds, DPI, miroir, nom) puis le **contenu exact du ZIP** avant l'export. Options : PNG individuels, SVG gardés, gang sheets PNG, PSD (un calque par design), PDF à la taille exacte. Noms réguliers comme `nom-du-pack_01_3po_300dpi.png`.
- **Thèmes** : Graphite menthe par défaut, et cinq autres (Chaud famille, Forêt douce, Bord de mer, Lavande, Framboise). Le fond reste neutre et les contrastes sont d'au moins 4,5:1. Le choix, le mode, la feuille, les marges et l'espace sont gardés sur l'appareil.
- **Projet enregistré automatiquement** : à la réouverture, l'outil propose de reprendre. « Nouveau projet » repart de zéro après confirmation.
- **Installable** sur téléphone et ordinateur, et utilisable sans réseau une fois ouvert une première fois.

## Comment l'utiliser

1. Ouvre le lien ci-dessus. Dans l'onglet **Pack**, choisis une **recette** (ou le mode Sublimation / DTF).
2. Touche le **+** et importe tes images (plusieurs, ZIP, ou coller).
3. Onglet **Designs** : règle la **largeur** (ou la hauteur) et les **copies** de chaque carte, en surveillant le badge DPI. Touche **Modifier** pour détourer ou vectoriser. Pour plusieurs à la fois, utilise **Sélectionner**.
4. Onglet **Feuille** : regarde le rangement, touche une tuile pour modifier son design, et **Réglages** pour la feuille, les marges et le miroir.
5. Onglet **Pack** : corrige ce qui est dans « À corriger ».
6. Onglet **Export** : donne un nom au pack, vérifie la liste, puis « Exporter le pack (ZIP) ».

Imprime à 100 %, sans « ajuster à la page ».

## Installer sur le téléphone

- **iPhone (Safari)** : bouton Partager, puis « Sur l'écran d'accueil ».
- **Android (Chrome)** : menu ⋮, puis « Installer l'application ».

## Tester

Il n'y a rien à installer, seulement Node.js 20 ou plus :

```
node --test
```

(ou `npm test`). Les tests couvrent la logique pure : conversions, rangement, DPI, miroir, détourage, historique, pinceau, vectorisation, encodeurs PNG/PSD/PDF/ZIP, import ZIP, doublons, « À corriger », recettes, actions en lot, variantes, largeur × hauteur, thèmes (contrastes), sauvegarde du projet, et la cohérence du cache hors-ligne.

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
js/                   modules ES : la logique pure est séparée de l'interface (app.js, ui.js, lot-ui.js, recettes-ui.js)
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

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
- **« À corriger »** (écran Pack) : liste triée par gravité (DPI trop bas, fond à détourer, design vide ou trop grand, doublons) avec une action en un tap. Contrôle d'impression complet : pixels **semi-transparents** (bouton « Netteté des bords »), **poussière** isolée (nettoyage), design **blanc sur blanc**, **lignes trop fines** pour s'imprimer. Les corrections sont appliquées à une copie : l'image d'origine n'est jamais modifiée, et chacune peut être annulée.
- **Pages automatiques**, rotation de 90° automatique, marges et espace respectés, % de remplissage, aperçu avec zoom au pincement, tuile touchée = éditeur.
- **Éditeur plein écran** : **Taille**, **Détourage** (tolérance, fond auto, pinceau effacer/restaurer, bord adouci, annuler/rétablir, maintenir pour voir l'avant/après) et **Format** (infos de la source, vectorisation SVG, téléchargement de l'image seule). Les originaux ne sont jamais modifiés.
- **Remplir l'espace libre** (écran Feuille) : l'outil propose des copies de tes designs dans les trous de la dernière page, avec le remplissage avant / après (en %). Rien n'est ajouté sans ton accord, et tu peux annuler. Une mini jauge dans l'écran Designs montre le nombre de pages et le remplissage de la dernière.
- **Améliorer les photos (JPG)** : dans l'éditeur, onglet Format, **réduire le bruit** (léger / fort) et **netteté** (légère / forte). C'est appliqué à une copie, ton original ne change pas.
- **Coût estimé** (écran Export) : tu entres le prix d'une feuille, l'outil donne le coût du pack et la part de chaque design. L'estimation compte chaque page au prix d'une feuille complète, même si la dernière est à moitié vide.
- **Contour autour des designs** (Feuille, Réglages) : trait blanc, noir ou d'une autre couleur, de 0 à 5 mm, qui suit la forme du design. Il apparaît sur la feuille, pas dans les fichiers individuels. **Lignes de découpe dans le PDF** : un trait magenta nommé « CutContour » autour de chaque design, pour les logiciels de découpe qui le reconnaissent.
- **Placement serré** (Feuille, Réglages) : un petit design peut se glisser dans le creux d'un autre (un L, un rond). L'outil compare avec le placement classique et ne garde le serré que s'il économise une page ou raccourcit la dernière d'au moins 2 %. Désactivé par défaut.
- **PDF vectoriel pour les SVG** : un SVG simple (formes, chemins, couleurs unies, contours, transparence) est écrit en vrai vectoriel dans le PDF, net à toute taille. Un SVG avec dégradé, texte, filtre, masque ou image reste en image, et l'outil te dit lesquels à la fin de l'export. Un design avec un contour reste en image aussi.
- **Projets** (écran Pack) : l'outil garde jusqu'à 10 versions automatiques (avant « Nouveau projet », avant d'ouvrir ou d'importer un projet), et tu peux enregistrer une copie ou un modèle. **Exporter / ouvrir un fichier `.gangsheet`** : un seul fichier (un ZIP) qui contient le projet et ses images, pour le sauvegarder ou le passer à un autre appareil. Ça reste sur ton appareil comme le reste.
- **Mémoire** : avant l'export, l'outil estime la mémoire nécessaire et affiche un avertissement si ça risque d'être trop pour l'appareil (selon `navigator.deviceMemory`, quand le navigateur le donne).
- **Mode Sublimation ou DTF** : le miroir est activé en sublimation, et une grande feuille est proposée en DTF.
- **Formats de feuille** : 8,5×11, 8,5×14, 11×17, 13×19 (sublimation), 22×24 (DTF) ou dimensions personnalisées (1 à 60 po).
- **Export guidé** : une liste verte/rouge de contrôle (designs, fonds, DPI, miroir, nom) puis le **contenu exact du ZIP** avant l'export. Options : PNG individuels, SVG gardés, gang sheets PNG, PSD (un calque par design), PDF à la taille exacte. Noms réguliers comme `nom-du-pack_01_3po_300dpi.png`. Option **Mockups + annonce** : une couverture (grille des designs, nom du pack, nombre de designs), un mockup t-shirt, un mockup mug et un `listing.txt` (titre, description, tags en français) à relire avant de publier.
- **Calculs lourds hors de l'écran** : le détourage automatique et la vectorisation tournent dans un Web Worker, l'export rend la main au navigateur régulièrement. Une barre de progression avec **Annuler** s'affiche ; annuler ne laisse aucun fichier à moitié créé. Sans Worker (vieux navigateur), le calcul se fait comme avant, sans pouvoir l'interrompre en cours de route.
- **Thèmes** : Graphite menthe par défaut, et cinq autres (Chaud famille, Forêt douce, Bord de mer, Lavande, Framboise). Le fond reste neutre et les contrastes sont d'au moins 4,5:1. Le choix, le mode, la feuille, les marges et l'espace sont gardés sur l'appareil.
- **Projet enregistré automatiquement** : à la réouverture, l'outil propose de reprendre. « Nouveau projet » repart de zéro après confirmation.
- **Français ou anglais** : la langue suit celle du navigateur (français par défaut si elle n'est pas reconnue). Tu peux la choisir à la main dans le menu du thème (Auto · Français · English) ; la page se recharge et ton projet est gardé. Les textes sont dans `js/i18n/fr.js` et `js/i18n/en.js` ; un test vérifie que les deux contiennent les mêmes clés.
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

(ou `npm test`). Les tests couvrent la logique pure : conversions, rangement, DPI, miroir, détourage, historique, pinceau, vectorisation, encodeurs PNG/PSD/PDF/ZIP, import ZIP, doublons, « À corriger », recettes, actions en lot, variantes, largeur × hauteur, préflight d'impression, annonce et noms des mockups, tâches du Worker, remplissage de l'espace libre, jauge, contour et lignes de découpe, projets et fichier `.gangsheet`, estimation de mémoire, placement serré, conversion SVG vers PDF vectoriel, performance (60 designs placés en quelques ms), thèmes (contrastes), sauvegarde du projet, et la cohérence du cache hors-ligne.

Pour essayer l'outil en local (le service worker demande `http://`, pas `file://`) :

```
python3 -m http.server 8000
```

puis ouvre http://localhost:8000.

## Mettre à jour

Le site est statique : aucun outil de compilation. GitHub Pages publie la branche `main`, à la racine.

1. Modifie les fichiers, puis lance `npm test` et `npx eslint .` (les deux doivent être propres ; `npx prettier --write js tests` pour le formatage).
2. Change le numéro de version, **aux deux endroits** : `js/version.js` et la constante `VERSION` de `sw.js` (un test vérifie qu'ils sont identiques).
3. Si tu as ajouté un fichier, ajoute-le à la liste `CACHED_FILES` de `sw.js` (un test vérifie que tous les modules y sont).
4. Si tu ajoutes du texte visible, mets-le dans `js/i18n/fr.js` **et** `js/i18n/en.js` : un test échoue si une clé manque d'un côté.
5. `git commit` puis `git push` : la nouvelle version est en ligne en une ou deux minutes.

Le cache hors-ligne va toujours chercher le réseau en premier. Quand tu es en ligne, tu as donc la dernière version publiée, jamais une ancienne copie.

## Structure

```
index.html            page unique (interface en français, traduite en anglais par js/i18n)
css/style.css         styles
js/                   modules ES (code, noms et commentaires en anglais) : la logique pure est séparée de l'interface (app.js, ui.js, bulk-ui.js, recipes-ui.js) ; worker.js + tasks.js + task-runner.js pour les calculs hors écran ; i18n.js + i18n/fr.js + i18n/en.js pour les textes ; legacy.js pour relire les données des anciennes versions (clés françaises)
js/vendor/            ImageTracer 1.2.6 (domaine public, Unlicense), minifié
tests/                tests node --test (dont un test qui vérifie les imports et un qui vérifie les catalogues fr/en)
e2e/                  scénarios navigateur Playwright (voir e2e/README.md)
eslint.config.mjs     règles ESLint (taille des fonctions, complexité, noms, ternaires imbriqués)
sw.js                 service worker (cache hors-ligne prudent)
manifest.webmanifest  installation comme application
icons/                icônes
```

## Limites à connaître

- Un seul design peut aller jusqu'à environ 16 millions de pixels (à peu près 13 × 13 po à 300 DPI). Au-delà, l'outil le dit.
- Une feuille personnalisée est limitée à 1 à 60 po par côté et 1 500 po² de surface.
- Les très grandes feuilles (22 × 24 po) en PSD peuvent demander beaucoup de mémoire (testé sur ordinateur seulement) : si ton téléphone peine, utilise le PNG ou le PDF.
- Les mockups sont des dessins simples (t-shirt et mug génériques), pas des photos. Le texte de l'annonce est un brouillon.
- Le calcul se fait dans un Worker, mais l'import d'un gros lot (une soixantaine d'images) occupe encore l'écran par moments (décodage des images). Mesuré sur un ordinateur : 60 images en environ 3 s, et la liste n'est pas « virtualisée » (121 designs passent, la fluidité n'a pas été mesurée sur téléphone).
- Le **placement serré** travaille sur une grille d'environ 1 mm ; sur de très grandes feuilles la grille est plus grossière. « Remplir l'espace libre » reste basé sur des rectangles.
- Le **PDF vectoriel** est hybride : l'image reste dessous et le vectoriel est dessiné par-dessus. Seuls les SVG simples sont convertis, et seulement dans le PDF de la feuille (pas encore dans un PDF par design).
- Le détecteur de doublons peut dire « Très proche de… » à tort sur des images presque unies.
- Les **lignes de découpe** (CutContour), le PSD et le PDF n'ont pas été essayés dans Photoshop, Cricut, Silhouette ni un RIP : ils sont vérifiés par les tests et en regardant le rendu.
- Le site publié sur GitHub Pages n'a pas pu être vérifié depuis l'environnement de développement : ouvre le lien pour confirmer.
- Les SVG de photos peuvent devenir très lourds : utilise le préréglage « Photo » et surveille l'avertissement.

## Droits

Tous droits réservés (aucune licence n'est fournie). La bibliothèque ImageTracer incluse dans `js/vendor/` est dans le domaine public.

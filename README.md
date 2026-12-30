# Immersive-Engine · Modèle de visite

Ce projet démarre avec la visite **Lac des Arolles**, un décor procédural de démonstration. La version d’origine du moteur figure dans `SOURCE-MOTEUR.txt`.

## Démarrer

Avec Node 24, depuis la racine du dossier.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Ouvrir l’adresse affichée par Vite. Ajouter `?leger=1` pour voir la version de lecture. En mode exploration, utiliser la souris, le tactile ou les flèches. Échap revient au récit.

## Créer une visite

| Où intervenir | Responsabilité |
|---|---|
| [content.ts](src/scenes/template/content.ts) | Titres, textes, heures décimales, plans et fiche de l’objet cliquable. Les plans sont ordonnés par étape. |
| [Scene.ts](src/scenes/template/Scene.ts) et [landscape.ts](src/scenes/template/landscape.ts) | Terrain, objets, animations, obstacles et cibles de sélection. |
| [environment.ts](src/scenes/template/environment.ts) | Ciel, soleil, brume et lampes. Le [contrat des ambiances](src/engine/Environment.ts) expose aussi le vent, la neige et les effets facultatifs. |
| [App.tsx](src/scenes/template/App.tsx), [style.css](src/scenes/template/style.css), [index.html](src/scenes/template/index.html) | Interface, repères HTML, lecture légère, identité visuelle et métadonnées. Le modèle utilise les polices système. |
| [src/library](src/library) | Géométrie, maisons, conifères, personnages et matériaux partagés. Ces modèles sont construits en TypeScript avec Three.js. |
| [Scene.ts du moteur](src/engine/Scene.ts) | Contrat qui relie le décor au moteur. L’application montre le montage avec `initialize(signal)` et le nettoyage avec `dispose()`. |

Commencer par une étape complète. Dans `content.ts`, changer le texte et les valeurs `p` (œil), `t` (point visé) et `hw` (demi-largeur à garder visible en portrait) de l’étape `refuge`. Dans `Scene.ts`, personnaliser l’appel à `cabin()` avec des options comme `roofColor` ou `shutters: false`. Si l’objet se déplace, adapter son obstacle, la boîte de clic et la destination d’orbite dans `addPick`. Utiliser une nouvelle `profileKey` pour la visite.

### Prompt à adapter

> Crée une visite immersive pour [lieu et objectif] à partir de cette copie. L’ordre des étapes est [étapes]. L’ambiance visuelle est [saison, lumière et matières]. L’interaction principale est [action]. Réutilise les modèles de la bibliothèque et règle les plans dans la scène. Termine une étape avec son texte, sa cible cliquable et sa version légère avant de construire les autres. Vérifie le trajet dans les deux sens, le portrait, l’orbite, le clavier et la sélection. Livre le HTML compilé, les sources et une note de vérification. Garde le travail local.

## Vérifier et livrer

```sh
npm run typecheck
npm test
npm run build
```

Ouvrir `dist-template/index.html`. Le HTML est autonome et inclut le code et les styles. Les tests Node examinent les modèles, le défilement, le trajet aller-retour, l’orbite et le rayon de sélection. Pour vérifier le rendu réel, parcourir la visite dans un navigateur sur ordinateur puis en portrait, essayer le mode léger et relever toute erreur de console.

## Intégrer la visite à une page

Le pointeur tient compte du décalage et de la mise à l’échelle CSS du canvas. Garder les repères dans le même conteneur que le canvas et appliquer les transformations au conteneur entier. Les coordonnées de `onPins` sont locales. Masquer un objet ou un de ses parents avec `visible = false` désactive sa sélection et son repère.

Le serveur et l’aperçu écoutent sur `127.0.0.1` par défaut. Pour une démonstration à distance, héberger le HTML compilé. Sur grand écran, comparer Économique et Élevé avant de choisir le profil. Le niveau économique peut descendre sous un pixel de rendu par pixel CSS.

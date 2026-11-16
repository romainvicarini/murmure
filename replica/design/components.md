# Composants : murmure

Tous les libellés sont écrits pour ce projet. Les icônes viennent de Lucide (licence ISC) et sont intégrées en SVG inline. La police est celle du système Windows : rien n'est embarqué. Les couleurs passent toujours par les variables de `tokens.css`, jamais par un code hexadécimal en dur.

Contraste vérifié avec `contrast.py` : 13 paires en clair et 14 en sombre, **0 échec AA**.

## Pilule d'état (S01)

**Fenêtre.** Electron, sans cadre, transparente, toujours au premier plan. Elle ne prend jamais le focus (`focusable: false`, `showInactive`). Elle est centrée en bas de l'écran actif, à 24 px du bord, et reste toujours sombre (`data-theme="dark"`).

**Tailles.**
- Au repos : 40 × 8 px, une barre discrète à 50 % d'opacité, qui s'élargit au survol.
- Active : 168 × 36 px, rayon `pill`.

**États.**

| état | affichage | durée |
| --- | --- | --- |
| repos | barre fine | permanent |
| écoute | pastille `listening` qui pulse, 12 barres d'onde (niveau RMS du micro), chrono `0:04` | pendant l'enregistrement |
| mains libres | comme écoute, avec un cadenas et le libellé « mains libres » | jusqu'à l'arrêt |
| traitement | 3 points animés en `processing` | jusqu'au résultat |
| succès | coche `success` | 600 ms, puis retour au repos |
| erreur | icône `danger` et message court (« Pas de réseau, texte copié ») | 4 s ; cliquable |
| micro muet | barres plates et « Je n'entends rien » | après 3 s de silence |
| hors ligne | badge « local » quand on a basculé sur les modèles locaux | tant que dure la bascule |

**Mode actif.** Si le mode n'est pas celui par défaut, un badge texte en `xs` s'affiche à droite (« Pro », « Mail »…).

**Animation.** Transitions `fast`. Aucune animation si `prefers-reduced-motion` est activé.

**Accessibilité.** `role="status"` et `aria-live="polite"`. L'état est annoncé en texte : « Écoute », « Traitement », « Inséré ». La pilule ne vole jamais le focus de l'application active.

## Bouton

- **Variantes :** primary (`accent` / `on-accent`), secondary (`surface` + `border`), ghost, danger.
- **Tailles :** sm 28 px, md 32 px.
- **États :**
  - défaut, survol, actif ;
  - focus-visible : anneau de 2 px en `focus`, décalé de 2 px ;
  - désactivé : opacité 0,5 ;
  - chargement : spinner, le libellé reste lisible par les lecteurs d'écran.
- **Style :** rayon `md`, texte `sm` en graisse 600.
- **Balisage :** un vrai `<button>`.
- **Écrans :** S03 à S10.

## Champ texte / zone de texte

- **Bordure :** `border-input`, 1 px.
- **États :**
  - défaut ;
  - focus : anneau `focus` ;
  - erreur : bordure `danger` et message en dessous, relié par `aria-describedby` ;
  - désactivé.
- **Zone de prompt :** police mono, redimensionnable verticalement.

## Capture de raccourci

- **États :**
  - vide : « Cliquez puis appuyez sur la combinaison » ;
  - en capture : bordure `accent` ;
  - valide : touches affichées en `kbd` ;
  - conflit : bordure `danger` et la raison, par exemple « Réservé par Windows (Win+L) », « Équivaut à AltGr sur clavier AZERTY » ou « Déjà utilisé par le mode Pro ».
- **Clavier :** Échap annule la capture, Retour arrière efface.
- **Écrans :** S04, éditeur de modes.

## Interrupteur

- **Balisage :** `<button role="switch" aria-checked>`.
- **Taille :** piste de 32 × 18 px.
- **États :** activé (`accent`), désactivé par l'utilisateur (`border-input`), indisponible.
- **Écrans :** S05, S06.

## Sélecteur

- **Balisage :** `<select>` natif, stylé. Il reste accessible et utilisable au clavier sans code en plus.
- **Utilisé pour :**
  - le micro ;
  - la langue (Français / English / Auto FR-EN) ;
  - le profil (Rapide gratuit / Local / Qualité) ;
  - le mode par défaut.

## Liste éditable

- **Contenu :** une clé et une valeur par ligne (terme du dictionnaire, ou déclencheur → texte).
- **Actions :**
  - ajouter, en haut de la liste ;
  - supprimer, via une icône avec `aria-label` ;
  - modifier directement dans la ligne.
- **États :**
  - vide : « Aucun mot pour l'instant. Ajoutez les noms que la dictée écorche, par exemple BurstFlow. » ;
  - remplie ;
  - en édition ;
  - erreur : doublon.
- **Écrans :** S07, S08.

## Ligne d'historique

- **Contenu :** heure, application, mode, texte final (tronqué à 2 lignes), latence (`xs`, `text-muted`), bouton copier.
- **États :** ok, échec d'insertion (badge `danger` et bouton « Copier »), vide, annulé.
- **Historique vide :** « Rien ici. Maintenez Ctrl droit et parlez. »
- **Historique désactivé :** « L'historique est désactivé dans Vie privée. »

## Toast / notification

- **Support :** notification native de Windows, via `Notification` d'Electron.
- **Cas :**
  - échec d'insertion : « Texte copié, collez-le avec Ctrl+V » ;
  - bascule en local ;
  - quota Groq atteint.

## Éditeur de modes (S10)

- **Disposition :** la liste des modes à gauche, un formulaire à droite.
- **Champs :**
  - nom ;
  - préfixe vocal ;
  - raccourci (capture) ;
  - interrupteur « Réécrire avec l'IA » ;
  - prompt (zone mono) ;
  - règles d'application (liste d'exe).
- **Bouton « Tester » :** envoie une phrase exemple et affiche le résultat sans rien insérer.
- **Modes intégrés :** on peut les modifier ou les réinitialiser, mais pas les supprimer.

## Primitives isolées

Une page `design.html` affichera chaque composant dans tous ses états, en clair et en sombre. Elle sera construite à l'étape UI (build 5), pas avant : la tranche verticale n'utilise que la pilule.

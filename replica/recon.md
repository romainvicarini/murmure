# Recon : app de dictée vocale de référence (Windows 11)

- **Nom de code du clone :** `murmure`. Il est temporaire : `replica-brand` proposera le vrai nom.
- **Périmètre :** la boucle de dictée sur Windows 11, c'est-à-dire raccourci maintenu → micro → STT → nettoyage LLM → insertion au curseur. Viennent ensuite les modes de réécriture, le dictionnaire, les raccourcis de texte et l'historique.
- **Pour :** Romain, en usage perso. Avant toute vente, consulter un juriste.
- **Date :** 2026-11-16

## Voie et règles

- **Clean-room.** On n'étudie que les fonctions et les schémas d'UX. Rien n'est repris du produit d'origine : ni code, ni bundle, ni appels réseau, ni libellés, ni icônes, ni nom.
- **Sources.** Uniquement des pages publiques, lues à la main. Le compte de Romain peut servir si c'est utile, mais c'est lui qui pilote et aucun mot de passe n'est partagé.
- **Conditions d'utilisation de l'original.** Lues en entier, version du 19/08/2026. Elles ne contiennent aucune clause de non-concurrence. Elles interdisent :
  - la décompilation pour accéder au code (§3.A) ;
  - l'usage des sorties de leur IA pour entraîner un modèle (§3.B) ;
  - les œuvres dérivées du service (§7) ;
  - l'accès automatisé (§3.A).

  La voie clean-room respecte tout cela. Les sorties de leur app ne serviront jamais de données de test ni d'entraînement.
- **Captures éventuelles.** Elles vont dans `replica/screens/`, sont exclues du dépôt par le `.gitignore` et ne sont jamais livrées.

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | centre d'aide : navigation | https://docs.wisprflow.ai/articles/5096240724-navigating-the-wispr-flow-app-desktop-ios-and-android | zones de l'app, réglages |
| 2 | centre d'aide : première dictée | https://docs.wisprflow.ai/articles/6409258247-starting-your-first-dictation | raccourcis, annulation, limites de durée |
| 3 | centre d'aide : texte non collé | https://docs.wisprflow.ai/articles/7971211038-fix-text-not-pasting-after-dictation | stratégie d'insertion, récupération |
| 4 | centre d'aide : configuration requise | https://docs.wisprflow.ai/articles/1036674442-supported-devices-and-system-requirements | Windows x64, permissions |
| 5 | nouveautés | https://wisprflow.ai/whats-new/march-2026 | transformations, micro, vie privée |
| 6 | tarifs | https://wisprflow.ai/pricing | fonctions réservées au plan payant |
| 7 | conditions d'utilisation | https://wisprflow.ai/terms-of-service | vérification légale ci-dessus |
| 8 | avis publics (styles, dictionnaire, snippets, command mode) | https://usevoicy.com/blog/wispr-flow-review/ , https://letterly.app/blog/wispr-flow-review/ | secondaires ; se contredisent par endroits |
| 9 | trackers de tarifs et de versions | https://pricingsaas.com/companies/wisprflow/diffs/2026D305 , https://releasebot.io/updates/wispr-flow | secondaires |
| 10 | prototype perso de Romain | `C:\Users\rom1v\projets\voiceprompt\voiceprompt.py` | retour d'expérience : bascule (pas de maintien), faster-whisper en local, Claude. Lu, pas modifié. |

**Source écartée volontairement :** un fichier « UX reference » publié dans un paquet npm tiers, qui décrit l'original en détail. Il ne fait pas partie des sources autorisées et pourrait contaminer le travail clean-room.

## Boucle principale

On maintient une touche, on parle, on relâche : le texte propre apparaît au curseur, dans n'importe quelle application.

## Écrans (original, Windows)

| ID | écran | accès | rôle | composants clés | états vus |
| --- | --- | --- | --- | --- | --- |
| S01 | Barre flottante (pilule d'état) | toujours visible en bas d'écran, déplaçable | retour visuel de la dictée | pilule, onde audio, menu contextuel | repos, écoute, mains libres, traitement, erreur d'insertion, micro muet, limite de durée proche |
| S02 | Menu de l'icône dans la zone de notification | clic droit sur l'icône | ouvrir le hub, coller la dernière transcription, aide, quitter | menu | - |
| S03 | Hub › Accueil / historique | icône ou menu | historique par date, recherche, copie, nouvel essai, stats | liste, recherche, compteur de mots | vide, rempli, ligne en échec (réessayer / récupérer) |
| S04 | Réglages › Général | Hub › Réglages | raccourcis, micro, langues | capture de raccourci, liste de micros, multi-sélection de langues | conflit de raccourci (déduit) |
| S05 | Réglages › Système | idem | lancement au démarrage, visibilité de la barre, notifications | interrupteurs | - |
| S06 | Réglages › Données et vie privée | idem | stockage de l'historique, synchro cloud, mode privé, export | interrupteurs, bouton d'export | - |
| S07 | Dictionnaire | Hub | vocabulaire perso, appris automatiquement à partir des corrections | liste, ajout, suppression | vide, rempli |
| S08 | Raccourcis de texte (snippets) | Hub | un déclencheur parlé insère un texte enregistré | liste déclencheur / texte | vide, rempli |
| S09 | Style | Hub | ton par catégorie d'application (perso, travail, mail, autre) | cartes de catégories, sélecteur de ton | - |
| S10 | Transformations (bêta) | Hub / raccourci | réécriture IA du texte sélectionné ; transformations intégrées et perso | liste, éditeur | - |
| S11 | Onboarding | premier lancement | permission micro, choix et test du raccourci, première dictée | assistant pas à pas | permission refusée |
| S12 | Notification d'échec | après un échec d'insertion | copier ou coller la transcription gardée | toast avec actions | - |
| S13 | Compte / plans | Réglages | facturation | - | hors périmètre |
| S14 | Réunions (notetaker) | Hub | transcription de réunions | - | hors périmètre |
| S15 | Bloc-notes flottant (bêta) | raccourci | notes rapides synchronisées | - | could |

## Parcours

```
F01 Dictée en maintenant la touche (le cœur)
    [n'importe quelle app] -> S01 écoute -> S01 traitement -> texte au curseur
    chemin nominal : 0 clic, 1 geste (maintenir puis relâcher)
    cas limites : appui < 0,5 s (ignoré), autre touche pressée pendant l'appui (annulation),
                  champ non éditable, fenêtre lancée en administrateur, pas de réseau,
                  silence, durée > 20 min

F02 Mains libres
    double-appui -> S01 mains libres -> appui -> traitement -> insertion
    cas limites : oubli d'arrêter (limite de durée)

F03 Annuler
    Échap pendant l'écoute -> S01 repos, rien n'est inséré

F04 Récupérer après un échec d'insertion
    S12 notification -> raccourci « coller la dernière transcription », ou S03 -> copier
    cas limites : application élevée (admin), bureau à distance

F05 Changer de micro
    menu contextuel de S01 ou S04 -> choisir le micro
    repli automatique si le casque est débranché

F06 Enrichir le dictionnaire
    S07 -> ajouter un terme
    ou corriger à la main un mot mal transcrit -> apprentissage automatique

F07 Raccourci de texte
    S08 -> créer (déclencheur, texte) -> dicter le déclencheur -> texte inséré

F08 Régler le ton par application
    S09 -> catégorie -> ton ; les dictées suivantes dans ces apps prennent ce ton

F09 Réécrire du texte sélectionné
    sélectionner -> raccourci -> dire la consigne
    -> texte remplacé, ou affiché dans une fenêtre à copier

F10 Changer le raccourci
    S04 -> capture -> validation (contrôle des conflits, déduit) -> test

F11 Premier lancement
    S11 permission micro -> raccourci -> essai -> fini (3 à 4 étapes)

F12 Réessayer une dictée ratée
    S03 -> ligne en échec -> réessayer (si l'audio est encore disponible)
```

**Objectif à battre pour F01 :** 0 clic et 1 geste, avec moins de 1,5 s entre le relâchement de la touche et l'apparition du texte (objectif fixé par Romain).

## Composants

| composant | variantes | états | utilisé sur |
| --- | --- | --- | --- |
| Pilule d'état | compacte, déployée | repos, écoute (onde), mains libres, traitement, succès, erreur | S01 |
| Visualiseur audio | barres | silence, signal, saturation | S01 |
| Menu contextuel | - | - | S01, S02 |
| Capture de raccourci | - | vide, en capture, conflit, valide | S04, S10 |
| Interrupteur | - | on, off, désactivé | S05, S06 |
| Sélecteur | micro, langue, ton, mode | ouvert, fermé | S04, S09 |
| Liste éditable | dictionnaire, raccourcis de texte, modes | vide, rempli, édition | S07, S08, S10 |
| Ligne d'historique | - | ok, échec, vide | S03 |
| Toast | info, erreur avec actions | - | S12 |
| Éditeur de consigne | - | lecture, édition, erreur de validation | S10 (ici : éditeur de modes) |

## Modèle de données déduit

```
Settings      hotkeys{dictate, handsFree, cancel, pasteLast, copyLast, transform},
              micDeviceId, micPriority[], languages[], launchAtStartup, barVisible,
              historyEnabled, storeAudio, providers{stt, llm}
              preuves : S04-S06, sources 1-3
              confiance : haute (sauf providers, propre au clone)

Transcript    id, createdAt, appName, rawText, finalText, modeId, durationMs,
              latencyMs{stt, llm, insert}, status (ok | insert_failed | empty | error), audioPath?
              preuves : S03, source 3 (réessayer / récupérer, audio gardé 14 j)
              confiance : haute (les latences sont propres au clone)

DictionaryEntry  id, term, spokenAs?, source (manual | learned), createdAt
              preuves : S07, avis
              confiance : moyenne

Snippet       id, trigger, text, createdAt
              preuves : S08, avis
              confiance : haute

Mode (= « style » ou « transformation »)  id, name, prompt, hotkey?, voicePrefix?, builtIn
              preuves : S09, S10, source 5
              confiance : moyenne (l'original sépare styles et transformations ; le clone les réunit)

AppRule       id, matcher (exe du processus | titre de fenêtre), modeId
              preuves : S09 (réglage par catégorie d'app)
              confiance : supposition sur le mécanisme exact

UsageStats    wordsTotal, wordsPerWeek, wpm
              preuves : S03
              confiance : moyenne
```

Relations :
- un Mode a plusieurs AppRule ;
- un Mode a plusieurs Transcript ;
- Settings est unique ;
- DictionaryEntry et Snippet sont indépendants.

## Matrice de fonctionnalités

Voir `features.csv`. Must : 18, should : 14, could : 9, skip : 6.

La matrice inclut aussi des demandes de Romain qui **n'existent pas** dans l'original (colonne `original` = `no`) : un raccourci par mode, un préfixe vocal (« perso : … »), une option 100 % locale, la latence affichée dans les logs. Elles ne comptent pas dans le calcul de parité, mais elles font partie du cahier des charges.

## Hors périmètre (ne peut pas ou ne doit pas être cloné)

- Les modèles STT et de nettoyage de l'original, qui sont propriétaires. Ils sont remplacés par des API publiques (Groq, OpenAI ou Deepgram, plus un LLM) ou par une option locale.
- Le compte, la synchro cloud, les équipes, la facturation, la conformité SOC 2 et HIPAA.
- Le notetaker de réunions, qui est un autre produit.
- Les apps Mac, iPhone et Android : elles vont au backlog.
- Le classement entre utilisateurs, qui repose sur leur réseau d'utilisateurs.
- L'apprentissage à partir de leurs données ou de leurs sorties : c'est interdit par leurs conditions (§3.B), et inutile ici.

## Taille

- **Volume :** environ 11 écrans utiles (S01 à S12, comptes exclus), 12 parcours, 7 entités.
- **Parties difficiles :**
  1. **Le raccourci maintenu global.** `globalShortcut` d'Electron ne voit pas le relâchement des touches, il faut donc un hook clavier bas niveau (module natif). Il faut aussi empêcher la touche de déclencher son action dans l'application active, par exemple le menu Démarrer avec Win.
  2. **Une insertion fiable partout.** Il faut sauvegarder le presse-papiers, coller, puis le restaurer avec un délai adapté à chaque application, avec la frappe simulée en repli. Limites à documenter : fenêtres lancées en administrateur (UIPI), bureaux à distance, jeux.
  3. **Une latence sous 1,5 s.** La chaîne enregistrement → STT → LLM → collage est séquentielle. Il faut un STT très rapide, un LLM petit et rapide, aucune réécriture en mode Brut, et une mesure de chaque étape.
- **Taille : M.** Comptez un week-end pour une boucle de base fonctionnelle mais brute. Atteindre la parité « must + should », testée pour de vrai sur la matrice d'applications, prendra quelques semaines.

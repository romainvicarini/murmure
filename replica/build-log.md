# Journal de construction : murmure

Ce journal sert à reprendre la session plus tard. Les entrées les plus récentes sont en haut.

## 2026-11-18 : build 3 : Groq actif, langue, historique, dictée sans champ texte

- **Groq branché :** clé enregistrée via `--key-from-clipboard`, qui la lit dans le presse-papiers, la chiffre dans `secrets.bin` puis vide le presse-papiers. La clé n'est jamais affichée et ne passe pas par le chat. Le collage dans la fenêtre de clé n'a pas marché chez Romain, cause non trouvée (bug ouvert).
- **Langue :** menu Langue (Français seul par défaut, FR/EN, Anglais seul). Forcer la langue supprime les erreurs de détection sur les phrases courtes.
- **Historique (S03) :** `history.jsonl` en local, 2 000 entrées au plus, désactivable. Fenêtre avec regroupement par jour, recherche, Copier, Supprimer, Tout effacer (double clic de confirmation) et compteur de dictées et de mots. Ouverture par clic gauche sur l'icône ou avec `--history`.
- **Pas de champ texte :** `GetGUIThreadInfo` et la classe de fenêtre écartent le bureau (Progman/WorkerW), la barre des tâches et les fenêtres sans contrôle actif. Dans ces cas, le texte reste au presse-papiers, la pilule affiche « Copié : Ctrl+V pour coller » et l'entrée est marquée « non collé ». Vérifié par une sonde : Chrome au premier plan → champ détecté, bureau → aucun, barre des tâches → aucun. Limite : sans UI Automation, une page web ou une app Electron sans champ texte focalisé compte comme une cible, donc le collage part dans le vide. L'historique sert alors de filet.
- Tests : 34/34, dont 4 nouveaux sur l'historique.

## 2026-11-17 : build 2 : nettoyage IA et démarrage avec Windows

### Nettoyage IA

- **Chaîne :** STT → filtre des phrases fantômes → `cleanup()` → insertion.
  - Groq (`llama-3.3-70b-versatile`, offre gratuite) quand le moteur Groq est actif.
  - En local : nettoyage par règles par défaut, Ollama `qwen2.5:7b` en option dans le menu.
- **Consigne :** écrite pour ce projet. Elle couvre les hésitations, les répétitions, les autocorrections (« non, plutôt… ») et la ponctuation. Elle garde la langue d'origine et interdit de répondre au contenu.
- **Garde-fous :**
  - sortie vide, trop longue, trop courte ou commençant par « Voici… » : rejetée ;
  - erreur ou délai dépassé : nettoyage par règles. La dictée n'est jamais perdue.
- **Règles (`basicClean`) :** elles retirent euh/heu/um/uh et les mots répétés (sauf « nous nous » et « vous vous »), en gardant la ponctuation.
- **Tests :** 30/30 en unitaire. Jeu d'évaluation `test/live` (6 phrases piégées FR/EN), lancé avec `LIVE=ollama|groq`.

### Ollama sur cette machine

- Quand le modèle est chargé, il calcule en 6 s (consigne de 329 tokens lue en 5,2 s, puis 11 tokens générés en 1 s), avec un bon résultat.
- Mais chaque requête **recharge le modèle (41 à 62 s)**. D'après `server.log`, un autre programme appelle Ollama à peu près chaque minute avec un autre modèle Qwen, ce qui force les rechargements.
- Le cas « réponse au lieu de nettoyage » n'a donc pas pu être évalué en entier : 3 cas sur 6 ont dépassé le délai.
- Décision : nettoyage local par règles par défaut.

### Démarrage avec Windows

- Mécanisme : `app.setLoginItemSettings`, qui écrit la clé `HKCU\…\Run\murmure`. En mode dev, cette clé pointe vers l'`electron.exe` du projet. L'installateur la remplacera par le vrai `.exe`.
- Case « Lancer avec Windows » dans le menu de l'icône.
- L'app tourne maintenant en processus détaché.

### Reste à faire

- Clé Groq pour mesurer la vraie latence, de bout en bout.
- Évaluation live avec Groq.
- Test vocal de Romain : le log ne montre encore aucune dictée de sa part.

## 2026-11-17 : build 1, tranche verticale (partielle, pas encore validée avec une vraie voix)

### Ce qui est codé

- **Socle :** Electron 45, electron-vite 6, TypeScript 5.9.
- **Raccourci :** uiohook-napi détecte l'appui et le relâchement.
- **Système :** koffi gère SendInput, la détection de l'appli active et celle des fenêtres admin.
- **Pilule :** elle capture le micro via un AudioWorklet et produit un WAV 16 kHz.
- **Transcription :** Groq (code écrit) et faster-whisper en local (sidecar Python). Le local prend le relais automatiquement si Groq échoue.
- **Collage :** tous les formats du presse-papiers sont sauvegardés puis restaurés.
- **Sécurité :** la clé Groq est chiffrée avec DPAPI.
- **Logs :** en JSON, avec la latence de chaque étape.

### Ce qui est vérifié

- `tsc` : 0 erreur. `vitest` : 17/17. Le build passe.
- L'app démarre et le sidecar est prêt en 1,2 s.
- SendInput accepte bien la structure de 40 octets et un tableau d'entrées.
- L'appli active est détectée.
- STT local sur l'échantillon de test : 0,5 s à chaud, transcription exacte (langue auto détectée : anglais).

### Test de bout en bout automatisé

La chaîne s'exécute en entier : le maintien est détecté, 11,9 s sont enregistrées, le STT est appelé. Mais la transcription revient **vide**, parce que le micro du portable capte mal le son joué par les haut-parleurs. Au 2e essai, Romain a cliqué pendant le test : annulation « mouse », ce qui est le comportement attendu. Romain doit refaire le test avec sa propre voix.

### Ce qui a été plus dur que prévu

- **API presse-papiers d'Electron 45 :** elle est désormais asynchrone (`read()` / `ClipboardItem`) et sa lecture est paresseuse. Il faut lire chaque format avant d'écrire, sinon il est perdu.
- **Smart App Control :** activé sur le PC, il bloque la DLL de numpy 2.5.5, trop récente pour avoir une réputation. numpy est figé en 2.2.6. Risque à surveiller pour l'installateur : toute DLL non signée peut être bloquée.
- **Bug corrigé :** la deuxième instance démarrait avant de quitter. Corrigé avec `app.exit(0)`.
- **Langue par défaut :** `language: auto` (FR/EN). Forcer `fr` sur de l'anglais massacre le texte.

### Reste à faire pour cette étape

- Test réel par Romain : Bloc-notes, puis 2 ou 3 autres applis.
- Clé Groq.
- Mesure de la latence réelle.

## 2026-11-16 : révision « gratuit d'abord »

- **Demande de Romain :** 0 €. Le raccourci par défaut lui est égal pour l'instant : on garde Ctrl droit, modifiable plus tard.
- **Mesures faites** (détails dans `architecture.md`, §7 bis) :

  | outil | modèle | temps mesuré |
  | --- | --- | --- |
  | faster-whisper | base | 0,55 s |
  | faster-whisper | small | ~3 s |
  | faster-whisper | turbo | 12,6 s |
  | Ollama | qwen2.5:7b | 4 s |
  | Ollama | qwen3:4b | inutilisable (réflexion forcée) |

- **Nouveau réglage par défaut :** le profil « Rapide gratuit » passe par Groq, en offre gratuite, pour le STT comme pour le LLM. Si Groq échoue, on bascule sur le profil Local. Claude Haiku devient une option payante (≈ 0,03 $/h).
- **Point bloquant pour le profil par défaut :** il faut une clé Groq gratuite, que Romain doit créer (j'attends son accord). En attendant, la tranche verticale démarre avec le STT local (faster-whisper base), qui ne demande aucune clé.

## 2026-11-16 : étape 3 (replica-architect)

- Point de validation 1 : feu vert de Romain. Ajout : **seulement français et anglais**. Matrice mise à jour : ligne STT passée en « FR + EN », détection automatique limitée à FR/EN et remontée en should.
- Architecture écrite dans `replica/architecture.md`. Principaux choix :
  - Electron + TS, electron-vite ;
  - uiohook-napi (appui/relâche) et koffi (SendInput, app active) ;
  - safeStorage pour les clés ;
  - YAML/JSON/JSONL pour les données, pas de serveur ;
  - transcription Groq par défaut, nettoyage par Claude ;
  - en local : faster-whisper et Ollama.
- Machine : Core Ultra 9 185H, 63 Go de RAM, Intel Arc, pas de NVIDIA. Ollama est déjà installé (qwen3:4b, qwen2.5:7b).
- Coût estimé Groq + Haiku 5.5 : ≈ 0,07 à 0,09 $ par heure de dictée.
- **⏸ Point de validation 2 : en attente.** Deux choix restent à faire par Romain : le modèle Claude et le raccourci par défaut.

## 2026-11-16 : étapes 1 et 2 (reverse-anything, replica-recon)

- **Choix de la voie (`reverse-anything`).** La cible est un produit commercial tiers, donc on passe par la voie clean-room. Le périmètre est Windows 11, en commençant par la boucle principale.
- **Pipeline prévu.** recon → architect → design → build → backend → test → diff → entrepreneur (seulement si Romain donne son accord) → brand. Les étapes launch et deploy ne tournent que si Romain décide de publier.
- **Skills écartés :** `clone-website`, `mirrorframe`, `android-reverse-engineering` et les skills CAD.
- **Projet.** Dossier `C:\Users\rom1v\projets\murmure` créé, `git init` fait sur la branche `main`.
- **Conditions d'utilisation de l'original.** Lues en entier : aucune clause de non-concurrence. La voie clean-room respecte ce qui est interdit : décompiler, créer des œuvres dérivées, entraîner un modèle sur leurs sorties, accéder au service de façon automatisée.
- **Recon.** Écrite à partir de 6 pages d'aide publiques et d'avis d'utilisateurs, dans `replica/recon.md` et `replica/features.csv`. La matrice compte 18 must, 14 should, 9 could et 6 skip.
- **Prototype existant.** J'ai trouvé `projets/voiceprompt/voiceprompt.py`, un prototype Python de Romain (dictée par bascule, faster-whisper, Claude). Je l'ai lu sans le modifier.
- **Compte de Romain sur l'original.** Pas utilisé pour l'instant : les pages publiques ont suffi pour la recon.
- **⏸ Point de validation 1 : j'attends le feu vert de Romain.**

## Prochaine étape (mise à jour)

Après le point de validation 2 : `replica-design`, puis l'étape 1 de `replica-build` (tranche verticale).

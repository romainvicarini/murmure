# Architecture : murmure (dictée vocale Windows, reconstruction clean-room)

Sources : `replica/recon.md`, `replica/features.csv`. Date : 2026-11-16.

Le template de `replica-architect` est pensé pour une app web SaaS (Postgres, auth, paiements). murmure est une app de bureau locale, donc deux sections changent de contenu :
- « schema » décrit des **fichiers locaux**, pas des tables SQL ;
- « API » décrit des **interfaces internes**, pas des routes HTTP.

Il n'y a pas de serveur.

## 1. Stack

| couche | choix | pourquoi (une phrase) |
| --- | --- | --- |
| app | **Electron + TypeScript** | C'est ta stack Node/TS : une seule base de code pour la logique, l'UI et l'installateur. Tauri serait plus léger (~10 Mo de RAM contre ~150 Mo) mais imposerait Rust, ce qui ne se justifie pas pour un usage perso. |
| outillage | **electron-vite** (main / preload / renderer) + **vitest** | electron-vite est le gabarit standard et recharge vite ; vitest teste la logique pure. |
| UI | **HTML/CSS + TypeScript, sans framework** | Il n'y a que deux petites fenêtres (pilule, réglages), React n'apporterait que du poids. Les tokens viendront de `replica-design`. |
| raccourci maintenu | **uiohook-napi** (hook clavier bas niveau, MIT) | Il donne keydown **et** keyup globaux, contrairement à `globalShortcut` d'Electron, et tourne sur son propre thread. |
| insertion + app active | **koffi** (FFI vers `user32.dll`) | Accès à `SendInput` (Ctrl+V et frappe Unicode `KEYEVENTF_UNICODE`), à `GetForegroundWindow` et au nom de l'exe actif, sans compiler de module C++. |
| presse-papiers | `clipboard` d'Electron | Sauvegarde puis restaure le texte, le HTML, le RTF et les images. |
| micro | `getUserMedia` dans la fenêtre pilule + AudioWorklet → PCM 16 kHz mono → WAV | API standard, permet de choisir le périphérique, aucun module natif. |
| clés API | **`safeStorage` d'Electron** (DPAPI Windows) | Les clés sont chiffrées avec ta session Windows, jamais en clair sur disque ni dans les logs. `keytar` est abandonné. |
| config | **YAML** pour les modes, le dictionnaire et les raccourcis de texte ; **JSON** pour les réglages ; le tout dans `%APPDATA%\murmure\` | Le YAML accepte les prompts sur plusieurs lignes et les commentaires, donc il s'édite bien à la main. |
| historique | **JSONL** (une ligne par dictée), rotation à 5 000 lignes | Évite un module natif SQLite à recompiler pour Electron ; chercher dans quelques milliers de lignes reste instantané. |
| STT rapide | **Groq `whisper-large-v3-turbo`** par défaut ; OpenAI `gpt-4o-mini-transcribe` et Deepgram Nova-3 en option | Groq est le moins cher et le plus rapide d'après les chiffres publics. |
| STT local | **faster-whisper** (processus Python séparé, modèle gardé en mémoire, HTTP sur `127.0.0.1`) | C'est ton choix, déjà éprouvé dans `voiceprompt`. Chez toi il tournera sur CPU uniquement (pas de NVIDIA). Alternative possible plus tard : whisper.cpp en Vulkan, pour profiter de l'Intel Arc. |
| LLM | **Claude** via `@anthropic-ai/sdk` ; **Ollama** en local (`qwen3:4b` déjà installé) | Les deux passent par une interface commune. Le choix du modèle Claude est à valider (voir §7). |
| installateur | **electron-builder → NSIS** (`.exe`) | Standard pour Electron ; installation par utilisateur, sans droits admin. |
| backend | **aucun** | Tout est local. Supabase plus tard, seulement si tu veux synchroniser les réglages. |

**Langues : français et anglais uniquement.** Le réglage `language` vaut `"fr"`, `"en"` ou `"auto"`. En `auto`, Whisper détecte la langue. S'il trouve autre chose que fr ou en, on relance en forçant `fr` : c'est rare et ça coûte un aller-retour.

## 2. Structure du code

```
murmure/
  package.json  electron.vite.config.ts  electron-builder.yml  tsconfig*.json
  src/main/
    index.ts                 démarrage, icône de notification, fenêtres, verrou d'instance unique
    hotkeys/hook.ts          uiohook → évènements press/release/double-tap, accords, Échap
    hotkeys/conflicts.ts     table des raccourcis réservés Windows + AltGr AZERTY + test globalShortcut
    audio/recorder.ts        pilote l'enregistrement dans la fenêtre pilule (IPC), reçoit le WAV
    pipeline/dictation.ts    orchestrateur : états, annulation, chronométrage par étape
    pipeline/text.ts         PUR : préfixe vocal, raccourcis de texte, commandes, choix du mode
    providers/stt/types.ts   interface SttProvider
    providers/stt/groq.ts | openai.ts | deepgram.ts | local.ts
    providers/llm/types.ts   interface LlmProvider
    providers/llm/anthropic.ts | ollama.ts
    insert/win32.ts          koffi : SendInput, fenêtre active, nom de l'exe
    insert/inserter.ts       presse-papiers → Ctrl+V → restauration ; repli frappe Unicode
    store/settings.ts | modes.ts | dictionary.ts | snippets.ts | history.ts | secrets.ts
    log.ts                   logs JSON, masquage des clés et (option) du texte dicté
  src/preload/               ponts IPC typés
  src/renderer/pill/         pilule d'état + capture micro
  src/renderer/settings/     réglages, éditeur de modes, dictionnaire, historique
  sidecar/stt_server.py      faster-whisper (venv local au projet, pas d'install globale)
  config/modes.default.yaml  modes livrés (copiés dans %APPDATA% au premier lancement)
  test/                      vitest
```

## 3. « Schéma » : fichiers locaux (`%APPDATA%\murmure\`)

```ts
// settings.json
interface Settings {
  language: 'fr' | 'en' | 'auto';
  hotkeys: {
    dictate: Hotkey;          // maintenir pour parler (défaut proposé : Ctrl droit)
    handsFreeDoubleTap: boolean;
    cancel: Hotkey;           // Échap pendant l'écoute
    pasteLast: Hotkey;        // re-coller la dernière transcription
  };
  micDeviceId: string | null; // null = périphérique par défaut
  minPressMs: number;         // appui plus court = ignoré (défaut 350)
  maxDictationSec: number;    // défaut 300, avertissement 15 s avant
  stt: { provider: 'groq' | 'openai' | 'deepgram' | 'local'; model?: string };
  llm: { provider: 'anthropic' | 'ollama'; model: string };
  defaultModeId: string;      // défaut 'perso'
  history: { enabled: boolean; storeText: boolean; storeAudio: boolean }; // audio : false
  insert: { method: 'paste' | 'type'; restoreDelayMs: number; perAppRestoreMs: Record<string, number> };
  launchAtStartup: boolean;
  logText: boolean;           // défaut false : les logs ne contiennent pas ce que tu dictes
}
type Hotkey = { keys: string[] };  // ex. ['RightCtrl'] ou ['Ctrl','Shift','F9']
```

```yaml
# modes.yaml (éditable à la main ou dans l'éditeur de modes)
modes:
  - id: brut
    name: Brut
    llm: false                 # aucune réécriture : le plus rapide
  - id: perso
    name: Perso
    voicePrefix: [perso]       # « perso : … » en début de phrase
    hotkey: null               # raccourci maintenu dédié, optionnel
    prompt: |
      (consigne écrite par nous, voir étape build)
  # pro, structure, mail, traduction : même forme
appRules:                      # la première règle qui correspond gagne ; sinon defaultModeId
  - match: { exe: slack.exe }
    mode: perso
  - match: { exe: olk.exe }      # nouvel Outlook
    mode: pro
  - match: { exe: outlook.exe }
    mode: pro
```

```yaml
# dictionary.yaml : termes injectés dans le prompt STT (indice de vocabulaire) et dans le prompt LLM
terms: [BurstFlow, ORIS, Supabase, Railway]
replacements: { "burst flow": BurstFlow, "oris": ORIS }   # correction déterministe après STT

# snippets.yaml : si toute la transcription correspond au déclencheur, on insère le texte tel quel
snippets:
  - trigger: "mon adresse mail"
    text: "rom1vicarini@gmail.com"
```

```ts
// history.jsonl : une ligne par dictée
interface HistoryEntry {
  id: string; createdAt: string;        // ISO 8601 UTC
  app: string;                          // ex. "slack.exe"
  modeId: string; language: 'fr' | 'en';
  raw?: string; final?: string;         // absents si storeText = false
  audioMs: number;
  latencyMs: { stop: number; stt: number; llm: number; insert: number; total: number };
  costUsd: number;                      // estimation STT + LLM
  status: 'ok' | 'insert_failed' | 'empty' | 'cancelled' | 'error';
  error?: string;
}
```

`secrets.bin` contient `{ groq?, anthropic?, openai?, deepgram? }`, chiffré par `safeStorage`. On le remplit depuis les réglages ou avec `murmure --set-key groq`. La valeur n'est jamais renvoyée en clair à l'UI.

## 4. Interfaces internes (remplace « API »)

```ts
interface SttProvider {
  id: string;
  transcribe(wav: Buffer, opts: { language: 'fr' | 'en' | 'auto'; vocabulary: string[]; signal: AbortSignal })
    : Promise<{ text: string; language: string; billedSec: number }>;
}

interface LlmProvider {
  id: string;
  rewrite(input: { text: string; mode: Mode; vocabulary: string[]; language: 'fr' | 'en'; appName: string },
          signal: AbortSignal): Promise<{ text: string; inputTokens: number; outputTokens: number }>;
}
```

Parcours d'une dictée (F01). Chaque flèche est chronométrée.

```
keydown(dictate) ─► pilule "écoute", démarrage micro, mémorise l'app active + mode éventuel
keyup ─► < minPressMs ? annule : stop micro ─► WAV
     ─► STT ─► remplacements du dictionnaire
     ─► snippet exact ? → insertion directe
     ─► commande vocale ? (« supprime la dernière phrase », « annule ») → action clavier
     ─► mode = préfixe vocal > raccourci du mode > règle d'app > défaut
     ─► mode.llm ? LLM(mode.prompt) : texte brut
     ─► insertion (presse-papiers → Ctrl+V → restauration ; repli frappe)
     ─► historique + log { stop, stt, llm, insert, total, coût }
Échap pendant l'écoute ─► annule, rien n'est envoyé ni inséré
```

Appels externes : uniquement des API officielles, avec **tes** clés.
- `POST https://api.groq.com/openai/v1/audio/transcriptions` (audio)
- `POST https://api.anthropic.com/v1/messages` via le SDK (texte)
- en option : OpenAI audio/transcriptions, Deepgram `/v1/listen`
- en local : `http://127.0.0.1:<port>` (sidecar faster-whisper), `http://127.0.0.1:11434` (Ollama)

## 5. Les points qui font mal

- **Raccourci maintenu.** uiohook **observe** les touches mais ne peut pas les **bloquer**. Le raccourci de dictée doit donc être une touche qui ne fait rien seule : Ctrl droit (défaut proposé), F13 à F24, ou un bouton de souris. Avec une lettre, elle serait tapée dans l'app. La touche Win seule ouvrirait le menu Démarrer, donc le contrôle de conflits la refuse.
- **AZERTY.** Ctrl+Alt équivaut à AltGr, qui sert à @, #, €… Le contrôle de conflits refuse donc les combinaisons Ctrl+Alt+touche.
- **Fenêtres admin (UIPI).** Une app non élevée ne reçoit pas le clavier des fenêtres admin et ne peut pas y coller. On détecte le cas, on affiche une notification et le texte reste dans le presse-papiers. Limite documentée.
- **Restauration du presse-papiers.** Si on restaure trop tôt, l'app colle l'ancien contenu (Word, Outlook et le bureau à distance sont lents). Le délai se règle par exe ; les valeurs par défaut seront mesurées pendant `replica-test`.
- **Premier mot coupé.** Le micro met 100 à 300 ms à s'ouvrir. Pour ne pas perdre le début, on garde un tampon de pré-enregistrement de 300 ms dès l'appui. L'option « micro toujours ouvert » est désactivée par défaut, sinon Windows afficherait l'indicateur micro en permanence.
- **Latence.** La chaîne est séquentielle. Budget pour une phrase courte (~5 s d'audio) :
  - arrêt et encodage : ~60 ms ;
  - STT Groq : ~300 à 500 ms ;
  - LLM : ~400 à 800 ms ;
  - insertion : ~100 ms.

  Total : **≈ 0,9 à 1,5 s**. C'est atteignable mais serré. En mode Brut, on vise ~0,6 s. **Le mode 100 % local sera plus lent** (CPU seul, estimation 2 à 4 s), et la doc le dira clairement.
- **Facturation Groq.** Chaque requête est facturée au minimum 10 s, ce qui renchérit un peu les dictées très courtes. C'est intégré au §7.
- **Hallucinations de Whisper sur le silence** (« Merci d'avoir regardé »…). On filtre par niveau sonore, on ignore un audio presque vide et on bloque une liste de phrases parasites connues.
- **Le LLM qui « répond » au lieu de nettoyer.** Si tu dictes une question, le modèle peut être tenté d'y répondre. Le prompt l'interdit explicitement, le texte est encadré par des balises, et on teste avec un jeu de phrases piégées.
- **Commandes vocales.** « Supprime la dernière phrase » ne peut agir que sur **notre dernière insertion**, et seulement si le curseur n'a pas bougé : on envoie autant de retours arrière que de caractères. Limite documentée.
- **Vie privée.** Par défaut, les logs ne contiennent ni le texte ni les clés, et l'audio n'est jamais écrit sur disque (sauf option activée).

## 6. Ordre de construction (un commit par étape)

1. **Tranche verticale** (S01 minimal) : Ctrl droit maintenu → micro → Groq → collage + restauration → log de latence. Moche, mais de bout en bout.
2. **Nettoyage LLM** (Claude) + mode Brut + filtre anti-hallucinations.
3. **Modes** : `modes.yaml`, 6 modes livrés, préfixe vocal, raccourci par mode, règles par application.
4. **Dictionnaire, raccourcis de texte, commandes vocales, historique JSONL, « coller la dernière ».**
5. **UI** : vraie pilule (`replica-design`), réglages, éditeur de modes, icône de notification, lancement au démarrage, contrôle de conflits dans la capture de raccourci.
6. **Fournisseurs alternatifs** : faster-whisper local, Ollama, OpenAI, Deepgram.
7. **Installateur NSIS + README** (installation, raccourcis, modes, coûts, vie privée, limites).
8. Ensuite : `replica-test` (matrice de 9 apps), `replica-diff`, `replica-brand`.

## 7. Coûts estimés par heure de dictée

Hypothèses :
- 1 h = 60 min d'audio parlé, découpées en ~360 dictées de 10 s ;
- environ 9 000 mots, soit ≈ 13 000 tokens de texte ;
- consigne + dictionnaire ≈ 600 tokens par appel LLM.

Prix publics relevés le 2026-11-16, à revérifier avant de s'engager.

**Transcription (STT)**

| fournisseur | prix public | coût / h de dictée |
| --- | --- | --- |
| Groq `whisper-large-v3-turbo` | 0,04 $/h (minimum 10 s facturé par requête) | **≈ 0,04 à 0,06 $** |
| OpenAI `gpt-4o-mini-transcribe` | ≈ 0,003 $/min (source tierce) | ≈ 0,18 $ |
| Deepgram Nova-3 (pré-enregistré) | ≈ 0,0043 à 0,0052 $/min | ≈ 0,26 à 0,31 $ |
| faster-whisper local | 0 $ | 0 $ (électricité) |

**Nettoyage (LLM)** : ≈ 230 000 tokens en entrée et ≈ 13 000 en sortie par heure. Prix tirés de la référence `claude-api` (cache du 2026-10-06).

| modèle | prix / MTok (entrée / sortie) | coût / h de dictée | latence attendue |
| --- | --- | --- | --- |
| **Claude Haiku 5.5** (`claude-haiku-5-5`) | 0,10 $ / 0,50 $ | **≈ 0,03 $** | la plus basse |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | 2 $ / 10 $ | ≈ 0,60 $ | moyenne |
| Claude Opus 5.5 (`claude-opus-5-5`) | 4 $ / 20 $ | ≈ 1,20 $ **+ tokens de réflexion** (non désactivable sur ce modèle) | la plus haute, incompatible avec < 1,5 s |
| Ollama `qwen3:4b` local | 0 $ | 0 $ | ~1 à 3 s sur ton CPU/iGPU (à mesurer) |

**Combinaisons**

| combinaison | coût / h | coût pour 1 h/jour sur un mois |
| --- | --- | --- |
| Groq + Haiku 5.5 (**recommandé**) | ≈ 0,07 à 0,09 $ | ≈ 2 à 3 $ |
| Groq + Sonnet 5.5 | ≈ 0,65 $ | ≈ 20 $ |
| Tout local (faster-whisper + Ollama) | 0 $ | 0 $, mais ≈ 2 à 4 s de latence |
| Pour comparaison : abonnement Pro de l'original | - | 12 à 15 $/mois |

Le cache de prompt Claude n'apportera sans doute rien : la consigne (~600 tokens) est sous le seuil minimal de mise en cache de la plupart des modèles. On le vérifiera avec `usage.cache_read_input_tokens`.

## 7 bis. Révision après validation 2 : objectif « gratuit », mesures réelles (2026-11-16)

Romain veut **ne rien payer**, ou presque rien. J'ai donc mesuré les options locales sur sa machine : Core Ultra 9 185H, CPU seul, faster-whisper en int8 sur 8 threads, Ollama 0.40.16.

Conditions du test :
- audio de 10,8 s, synthétisé en anglais (pas de voix française installée) ;
- les chiffres sont des mesures « à chaud » (modèle déjà chargé) ;
- le contenu de la phrase est le même partout. Groq n'a pas pu être mesuré, faute de clé.

| étape | modèle | temps mesuré | remarque |
| --- | --- | --- | --- |
| STT local | faster-whisper `base` | **≈ 0,55 s** | transcription exacte sur l'anglais propre ; le français sera moins bon |
| STT local | faster-whisper `small` | ≈ 2,5 à 3,4 s | |
| STT local | faster-whisper `large-v3-turbo` | ≈ 12,6 s | inutilisable en local sur ce CPU |
| nettoyage local | Ollama `qwen2.5:7b` | ≈ 4,0 s (37 tokens) | **bon résultat** : « non, plutôt mardi » bien appliqué |
| nettoyage local | Ollama `qwen3:4b` | sortie vide après 120 tokens | le modèle « réfléchit » malgré `think:false` et `/no_think` dans cette version : écarté |

Conclusions :
- **Tout local = gratuit, mais lent.** Avec base + qwen2.5:7b, on est à ≈ 4,5 s ou plus. En sautant le LLM au profit d'un nettoyage par règles (euh, répétitions), on tombe à ≈ 0,7 s, mais sans autocorrection intelligente ni modes.
- **Groq, offre gratuite** (limites relevées sur des sources tierces, à confirmer dans la console Groq) :
  - transcription : ≈ 2 000 requêtes/jour et ≈ 8 h d'audio/jour ;
  - LLM `llama-3.1-8b-instant` : ≈ 14 400 requêtes/jour.

  C'est largement au-dessus d'un usage perso, pour **0 €** et une latence attendue < 1,5 s. En contrepartie, l'audio et le texte partent chez Groq.

**Nouveau plan par défaut (« gratuit d'abord »)**

| profil | STT | LLM | coût | latence |
| --- | --- | --- | --- | --- |
| **Rapide gratuit** (défaut) | Groq `whisper-large-v3-turbo` (offre gratuite) | Groq, modèle gratuit (`llama-3.1-8b-instant` ou mieux, choisi par test) | 0 € | ≈ 1 s attendu, à mesurer |
| **Local** (hors ligne, vie privée) | faster-whisper `base` ou `small` | règles seules, ou Ollama `qwen2.5:7b` | 0 € | ≈ 0,7 s (règles) à ≈ 5 s (LLM) |
| **Qualité** (option) | Groq | Claude Haiku 5.5 | ≈ 0,03 $/h | ≈ 1,5 s |

Repli automatique : si Groq échoue (pas de réseau, quota atteint), on bascule sur le profil Local et la pilule le signale. Ajout dans les fournisseurs : `providers/llm/groq.ts`, qui utilise l'API chat compatible OpenAI de Groq, appelée par `fetch`. À tester plus tard : whisper.cpp avec Vulkan, pour exploiter l'Intel Arc et accélérer le STT local.

Note : le venv de `projets/voiceprompt` est cassé (il pointe vers un Python 3.14 supprimé). Je n'y ai pas touché. Les tests ont tourné dans un venv temporaire du scratchpad. Les modèles Whisper `small` et `large-v3-turbo` ont été téléchargés dans le cache Hugging Face de l'utilisateur.

## 8. Ce qu'il faudra (avec ton accord, le moment venu)

- **Clé Groq** : création d'un compte, offre gratuite disponible. Nécessaire dès l'étape 1.
- **Clé Anthropic** : tu en as déjà une pour `voiceprompt`. On la stockera via `safeStorage`, pas dans un fichier en clair.
- **`npm install` local au projet** (Electron, uiohook-napi, koffi, SDK Anthropic…) : aucune installation globale.
- **Étape 6** : un **venv Python local** dans `murmure/sidecar` et le téléchargement du modèle Whisper (~1,6 Go pour large-v3-turbo, ~500 Mo pour small). Ollama est déjà installé.
- **Optionnel** : clés OpenAI et Deepgram, si tu veux comparer.

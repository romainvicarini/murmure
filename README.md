# Murmure

Typing long messages is slow, and dictation built into Windows leaves the "ums", repetitions and missing punctuation in the text. Murmure is a dictation app for Windows: hold a key, speak, release, and clean text is pasted where the cursor is, in any application.

<p>
  <img src="docs/pill-listening.png" alt="Pill while listening">
  <img src="docs/pill-processing.png" alt="Pill while transcribing">
</p>

<img src="docs/history.png" width="560" alt="Local history of dictations">

The screenshots are rendered from the app's windows with sample dictations.

The interaction model comes from [Wispr Flow](https://wisprflow.ai), which I use: hold-to-talk, a small pill at the bottom of the screen, AI cleanup and pasting at the cursor. Murmure is my own rebuild of that idea, written from its public documentation only (no code, assets or network calls from the original). The study is in [`replica/`](replica): feature matrix, architecture, cost estimates and design tokens.

## How it works

```mermaid
flowchart LR
    Key[Right Ctrl held<br/>uiohook-napi] --> Mic[Pill window<br/>AudioWorklet, 16 kHz WAV]
    Mic -->|release| STT{Speech to text}
    STT -->|default| Groq[Groq<br/>whisper-large-v3-turbo]
    STT -->|offline or fallback| Local[faster-whisper<br/>Python sidecar on 127.0.0.1]
    Groq --> Clean{Cleanup}
    Local --> Clean
    Clean -->|Groq| LLM[llama-3.3-70b]
    Clean -->|local| Rules[rules, or Ollama]
    LLM --> Guard[output checks]
    Rules --> Guard
    Guard --> Paste[clipboard saved, Ctrl+V via SendInput,<br/>clipboard restored]
    Paste --> Hist[(history.jsonl)]
```

## Technical choices

- **A low-level keyboard hook instead of Electron shortcuts.** `globalShortcut` only reports key presses. Hold-to-talk needs the release too, so the key is read with `uiohook-napi`. Right Ctrl combined with another key (Ctrl+C) is not treated as a dictation, and a mouse click cancels.
- **Win32 through FFI.** `koffi` calls `SendInput`, `GetForegroundWindow` and `GetGUIThreadInfo` without compiling a native module. That is how Murmure pastes, finds the target app, and detects when no text field has focus (desktop, taskbar). In that case the text stays on the clipboard and the pill says so.
- **The clipboard is restored.** Text, HTML, RTF and images are saved before the paste and put back after, so dictation does not overwrite what the user had copied.
- **The cleanup model is not trusted blindly.** Its prompt removes hesitations, repetitions and self-corrections ("Tuesday, no, Wednesday") and forbids answering the content. Empty, too long, too short or "Here is..." outputs are rejected, and any error or timeout falls back to rule-based cleanup. A dictation is never lost.
- **Local fallback.** If Groq fails, faster-whisper runs in a Python sidecar kept warm in memory. Measured on my laptop CPU for 10.8 s of audio: `base` 0.55 s, `small` 2.5 to 3.4 s, `large-v3-turbo` 12.6 s. `small` is the local default because `base` is weaker in French.
- **Language forced by default.** Whisper's language detection is unreliable on short sentences, so the menu offers French only, French or English, and English only.
- **Keys encrypted with the Windows session.** API keys are stored with Electron `safeStorage` (DPAPI), never in plain text or in logs. `--key-from-clipboard` saves a key without displaying it.
- **No framework for two small windows.** The pill and the history window are plain HTML, CSS and TypeScript.

## Stack

Electron 45, TypeScript 5.9, electron-vite, Vitest, uiohook-napi, koffi, Groq API, faster-whisper (Python), Ollama (optional).

## Run locally

Windows 10 or 11, Node.js 20+, Python 3.12 for offline transcription.

```powershell
git clone https://github.com/romainvicarini/murmure.git; cd murmure
npm install
npm run sidecar:setup        # optional: local faster-whisper
npm run dev                  # then: tray icon > Groq key, hold Right Ctrl and speak
```

Tests: `npm test` (34 unit tests). `LIVE=groq npm test` also runs the cleanup evaluation on six tricky French and English sentences.

## Project layout

```
src/main/
  hotkeys/            hold detection and cancellation
  insert/             SendInput, focused-field detection, clipboard save and restore
  pipeline/           dictation flow, cleanup, phantom-phrase filter
  providers/stt/      Groq and local faster-whisper
  providers/llm/      Groq and Ollama
  store/              settings, encrypted keys, history
src/renderer/         pill, history and key windows
sidecar/              faster-whisper HTTP server
replica/              product study, architecture, design tokens
test/
```

## Known limits

- Windows only.
- End-to-end latency with Groq has not been measured yet. The target in [`replica/architecture.md`](replica/architecture.md) is 0.9 to 1.5 s for a short sentence.
- Without UI Automation, a web page or Electron app with no focused field still counts as a target, so the paste can go nowhere. The history keeps the text.
- Local cleanup with Ollama is slow when another program keeps swapping models (41 to 62 s reloads observed).
- No installer yet.
- Design notes in `replica/` are in French.

## Next

- Measure latency per stage on real dictations.
- Rewrite modes (formal, bullet list), a personal dictionary and text shortcuts.
- NSIS installer with `electron-builder`.

## License

[MIT](LICENSE)

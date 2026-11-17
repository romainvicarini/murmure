"""Serveur de transcription local pour murmure (faster-whisper, CPU).

Lancé par l'app : python -I stt_server.py --model base
Écoute sur 127.0.0.1 (port libre choisi par l'OS) et affiche « READY <port> » quand le modèle est chargé.
POST /transcribe?language=fr|en|auto&prompt=... avec un WAV PCM 16 bits mono en corps de requête.
"""

import argparse
import io
import json
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import numpy as np
from faster_whisper import WhisperModel

ALLOWED = {"fr", "en"}


def load_wav(data: bytes) -> np.ndarray:
    with wave.open(io.BytesIO(data)) as w:
        if w.getsampwidth() != 2 or w.getnchannels() != 1:
            raise ValueError("WAV attendu : PCM 16 bits mono")
        frames = w.readframes(w.getnframes())
    return np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="base")
    parser.add_argument("--threads", type=int, default=8)
    args = parser.parse_args()

    model = WhisperModel(args.model, device="cpu", compute_type="int8", cpu_threads=args.threads)
    lock = threading.Lock()  # un seul décodage à la fois

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):  # pas de texte dicté dans la sortie
            pass

        def do_POST(self):
            url = urlparse(self.path)
            if url.path != "/transcribe":
                self.send_error(404)
                return
            query = parse_qs(url.query)
            language = query.get("language", ["fr"])[0]
            prompt = query.get("prompt", [""])[0] or None
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            started = time.perf_counter()
            try:
                audio = load_wav(body)
                with lock:
                    segments, info = model.transcribe(
                        audio,
                        language=language if language in ALLOWED else None,
                        beam_size=1,
                        initial_prompt=prompt,
                        vad_filter=True,
                    )
                    text = " ".join(s.text.strip() for s in segments)
                    detected = info.language
                    if language not in ALLOWED and detected not in ALLOWED:
                        segments, _ = model.transcribe(audio, language="fr", beam_size=1, initial_prompt=prompt)
                        text, detected = " ".join(s.text.strip() for s in segments), "fr"
                payload = {"text": text, "language": detected, "ms": round((time.perf_counter() - started) * 1000)}
                status = 200
            except Exception as exc:  # noqa: BLE001 - on renvoie l'erreur à l'app
                payload, status = {"error": str(exc)}, 500
            data = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    print(f"READY {server.server_address[1]}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()

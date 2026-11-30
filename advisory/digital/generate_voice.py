#!/usr/bin/env python3
"""Generate ElevenLabs voiceover MP3s for the Digital Wellbeing deck.

Usage (run inside this folder):
    python3 generate_voice.py                 # Eleven v4, American female voice
    python3 generate_voice.py --list-voices   # show voices in your account
    python3 generate_voice.py --voice VOICE_ID
    python3 generate_voice.py --only 3 7      # regenerate selected slides

The API key is read from the ELEVENLABS_API_KEY environment variable,
or you are asked for it (input is hidden). It is never saved to disk.
Output: audio/slide02.mp3 ... audio/slide11.mp3 (narration text in narration.json).
"""
import argparse, getpass, json, os, sys, urllib.request, urllib.error

MODEL = "eleven_v4"          # ElevenLabs Eleven v4
PREFERRED = ["Sarah", "Rachel", "Jessica", "Matilda", "Laura", "Alice"]  # natural US female voices, tried in order
HERE = os.path.dirname(os.path.abspath(__file__))

def call(url, key, body=None):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
                                 method="POST" if body else "GET",
                                 headers={"xi-api-key": key, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice", help="voice ID; default = an American female voice from your account")
    ap.add_argument("--list-voices", action="store_true")
    ap.add_argument("--only", nargs="*", type=int)
    ap.add_argument("--stability", type=float, default=0.5)
    ap.add_argument("--similarity", type=float, default=0.75)
    a = ap.parse_args()
    key = os.environ.get("ELEVENLABS_API_KEY") or getpass.getpass("ElevenLabs API key (hidden): ").strip()
    if a.list_voices:
        for v in json.loads(call("https://api.elevenlabs.io/v1/voices", key))["voices"]:
            labels = ", ".join(f"{k}={x}" for k, x in (v.get("labels") or {}).items())
            print(f'{v["voice_id"]}  {v["name"]:<20} {labels}')
        return
    if not a.voice:
        voices = json.loads(call("https://api.elevenlabs.io/v1/voices", key))["voices"]
        def us_female(v):
            l = {k: str(x).lower() for k, x in (v.get("labels") or {}).items()}
            return l.get("gender") == "female" and "americ" in l.get("accent", "")
        pick = next((v for n in PREFERRED for v in voices if v["name"].split()[0].strip(" -") == n and us_female(v)), None) \
            or next((v for v in voices if us_female(v)), None)
        if not pick:
            sys.exit("No American female voice found. Run with --list-voices and pass --voice <ID>.")
        a.voice = pick["voice_id"]
        print(f'Using voice: {pick["name"]} ({a.voice})')
    nar = json.load(open(os.path.join(HERE, "narration.json"), encoding="utf-8"))
    os.makedirs(os.path.join(HERE, "audio"), exist_ok=True)
    for n, text in sorted(nar.items(), key=lambda x: int(x[0])):
        if a.only and int(n) not in a.only:
            continue
        out = os.path.join(HERE, "audio", f"slide{int(n):02d}.mp3")
        print(f"Slide {n} ...", end=" ", flush=True)
        try:
            mp3 = call(f"https://api.elevenlabs.io/v1/text-to-speech/{a.voice}?output_format=mp3_44100_128", key,
                       {"text": text, "model_id": MODEL, "language_code": "en",
                        "voice_settings": {"stability": a.stability, "similarity_boost": a.similarity}})
        except urllib.error.HTTPError as e:
            print("FAILED:", e.code, e.read().decode()[:300]); sys.exit(1)
        open(out, "wb").write(mp3)
        print("saved", os.path.relpath(out, HERE))
    print("Done. Open index.html and press V (or the Voiceover button).")

if __name__ == "__main__":
    main()

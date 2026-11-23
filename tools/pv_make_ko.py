r"""구동사 200 - 한국어 해설 음성 만들기 (구글 ko-KR-Neural2-A)

사용법 (사이트 폴더 = C:\Users\kk\Desktop\preposition\preposition 에서):
  1) $env:GOOGLE_TTS_KEY="키"        (my-trial 때 쓴 키 그대로)
  2) python tools\pv_make_ko.py --limit 5   (시험: 5개만, tools\pv_ko 폴더에 생김)
  3) python tools\pv_make_ko.py             (전체)
이미 만든 파일은 건너뛰니 중간에 멈춰도 다시 실행하면 이어서 해요.
"""
import argparse, base64, getpass, hashlib, json, os, sys, time, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
URL = "https://texttospeech.googleapis.com/v1/text:synthesize?key="


def synth(key, text, tries=4):
    body = json.dumps({"input": {"text": text}, "voice": {"languageCode": "ko-KR", "name": "ko-KR-Neural2-A"},
                       "audioConfig": {"audioEncoding": "MP3"}}).encode()
    for n in range(tries):
        req = urllib.request.Request(URL + key, data=body, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return base64.b64decode(json.load(r)["audioContent"])
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "ignore")
            if e.code in (429, 500, 503) and n < tries - 1:
                time.sleep(2 * (n + 1)); continue
            raise RuntimeError("HTTP %s: %s" % (e.code, msg[:300]))
        except Exception:
            if n < tries - 1:
                time.sleep(2 * (n + 1)); continue
            raise


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    key = os.environ.get("GOOGLE_TTS_KEY") or getpass.getpass("Google API 키 (화면에 안 보여요): ").strip()
    if not key:
        sys.exit("키가 없어요.")
    script = json.load(open(os.path.join(ROOT, "pv_script.json"), encoding="utf-8"))
    texts = []
    for k in sorted(script):
        for r in script[k]:
            if r["say_ko"] and r["say_ko"] not in texts:
                texts.append(r["say_ko"])
    if a.limit:
        texts = texts[:a.limit]
    out = os.path.join(HERE, "pv_ko")
    os.makedirs(out, exist_ok=True)
    print("%d문장 / %d글자" % (len(texts), sum(len(t) for t in texts)))
    done = 0
    for i, t in enumerate(texts, 1):
        p = os.path.join(out, hashlib.sha1(t.encode("utf-8")).hexdigest() + ".mp3")
        if os.path.exists(p) and os.path.getsize(p) > 0:
            continue
        try:
            data = synth(key, t)
        except RuntimeError as e:
            print("\n[%d] 실패: %s\n  %s" % (i, t, e)); sys.exit(1)
        open(p, "wb").write(data); done += 1
        if done % 25 == 0 or i == len(texts):
            print("  %d/%d 진행" % (i, len(texts)), flush=True)
        time.sleep(0.05)
    print("끝! 새로 %d개" % done)


if __name__ == "__main__":
    main()

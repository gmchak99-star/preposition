#!/usr/bin/env python3
"""구동사 200 음성 만들기 (콩알 PC에서 실행)

준비
  1) ffmpeg 설치 (명령 프롬프트에서 ffmpeg -version 이 나오면 OK)
  2) 구글 클라우드 Text-to-Speech API 키를 환경변수 GOOGLE_TTS_KEY 에 넣기 (my-trial 때 쓴 것과 같은 키)
       Windows(PowerShell):  $env:GOOGLE_TTS_KEY = "여기에키"
  3) 이 파일을 사이트 폴더(index.html 있는 곳)의 tools 폴더에 둔 채로 실행

실행 예
  python tools/pv_make_audio.py --voices f --pages d01        (시험: Day 01, 여성 Neural2만)
  python tools/pv_make_audio.py --voices f,m                  (전체, Neural2 여성+남성)
  python tools/pv_make_audio.py --voices f,m,hf,hm            (4가지 목소리 전부)

결과
  audio/pv/dNN_ko_<목소리>.mp3, dNN_en_<목소리>.mp3  + pv_audio.js (시간표)
  이미 만든 문장은 tools/pv_cache 에 저장돼서, 중간에 멈춰도 다시 실행하면 이어서 해요.
"""
import argparse, base64, hashlib, io, json, math, os, struct, subprocess, sys, time, wave
import urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', 'pv_cache')
RATE = 24000
PAD = 8.0          # 따라 말하기용 무음 길이(초). 앱에서 0~8초로 줄여 써요.
GAP_ROW = 0.7      # 문장 사이 쉼
GAP_LANG = 0.4     # 한국어 -> 영어 사이 쉼
GAP_ENTRY = 1.5    # 구동사 하나가 끝난 뒤 쉼

VOICES = {
    'f':  {'name': '여성 · Neural2', 'en': 'en-US-Neural2-F', 'ko': 'ko-KR-Neural2-A', 'ko_lang': 'ko-KR'},
    'm':  {'name': '남성 · Neural2', 'en': 'en-US-Neural2-D', 'ko': 'ko-KR-Neural2-C', 'ko_lang': 'ko-KR'},
    'hf': {'name': '여성 · 고품질', 'en': 'en-US-Chirp3-HD-Aoede', 'ko': 'ko-KR-Chirp3-HD-Aoede', 'ko_lang': 'ko-KR'},
    'hm': {'name': '남성 · 고품질', 'en': 'en-US-Chirp3-HD-Charon', 'ko': 'ko-KR-Chirp3-HD-Charon', 'ko_lang': 'ko-KR'},
}


def silence(sec):
    return b'\x00\x00' * int(RATE * sec)


def mock_clip(text):
    n = max(0.4, len(text) * 0.06)
    return b''.join(struct.pack('<h', int(3000 * math.sin(2 * math.pi * 440 * i / RATE))) for i in range(int(RATE * n)))


_KEY = []


def get_key():
    if not _KEY:
        k = os.environ.get('GOOGLE_TTS_KEY') or os.environ.get('GOOGLE_TTS_API_KEY')
        if not k:
            import getpass
            k = getpass.getpass('Google API 키 (입력은 화면에 안 보여요): ').strip()
        if not k:
            sys.exit('키가 없어요.')
        _KEY.append(k)
    return _KEY[0]


def synth(text, voice_name, lang, mock):
    if mock:
        return mock_clip(text)
    key = hashlib.sha1((voice_name + '|' + text).encode('utf-8')).hexdigest()
    path = os.path.join(CACHE, key + '.pcm')
    if os.path.exists(path):
        return open(path, 'rb').read()
    api = get_key()
    body = json.dumps({'input': {'text': text}, 'voice': {'languageCode': lang, 'name': voice_name},
                       'audioConfig': {'audioEncoding': 'LINEAR16', 'sampleRateHertz': RATE}}).encode('utf-8')
    req = urllib.request.Request('https://texttospeech.googleapis.com/v1/text:synthesize?key=' + api, body,
                                 {'Content-Type': 'application/json'})
    for attempt in range(5):
        try:
            res = json.load(urllib.request.urlopen(req, timeout=60))
            break
        except urllib.error.HTTPError as e:
            msg = e.read().decode('utf-8', 'replace')[:300]
            if e.code in (429, 500, 503) and attempt < 4:
                time.sleep(2 * (attempt + 1)); continue
            sys.exit('구글 음성 오류 %s (%s): %s' % (e.code, voice_name, msg))
    w = wave.open(io.BytesIO(base64.b64decode(res['audioContent'])))
    if w.getframerate() != RATE or w.getnchannels() != 1:
        sys.exit('예상과 다른 음성 형식: %s Hz' % w.getframerate())
    pcm = w.readframes(w.getnframes())
    os.makedirs(CACHE, exist_ok=True)
    open(path, 'wb').write(pcm)
    return pcm


def dur(pcm):
    return len(pcm) / 2 / RATE


def build_page(key, rows, mode, v, mock):
    out, times, t = [], {}, 0.0
    last_entry = None
    for r in rows:
        if last_entry is not None and r['entry'] != last_entry:
            out.append(silence(GAP_ENTRY)); t += GAP_ENTRY
        last_entry = r['entry']
        start, end = None, None
        parts = []
        if mode == 'ko' and r['say_ko']:
            parts.append(synth(r['say_ko'], v['ko'], v['ko_lang'], mock))
        if r['say_en']:
            parts.append(synth(r['say_en'], v['en'], 'en-US', mock))
        if not parts:
            times[r['i']] = None
            continue
        start = t
        for n, p in enumerate(parts):
            out.append(p); t += dur(p)
            if n < len(parts) - 1:
                out.append(silence(GAP_LANG)); t += GAP_LANG
        end = t
        times[r['i']] = [round(start, 2), round(end, 2)]
        tail = PAD if r['pad'] else GAP_ROW
        out.append(silence(tail)); t += tail
    return b''.join(out), times


def to_mp3(pcm, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    p = subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                        '-codec:a', 'libmp3lame', '-b:a', '48k', path], input=pcm)
    if p.returncode:
        sys.exit('ffmpeg 오류. ffmpeg가 설치돼 있는지 확인해 주세요.')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--voices', default='f,m')
    ap.add_argument('--pages', nargs='*', help='예: d01 d02 (없으면 전체)')
    ap.add_argument('--mock', action='store_true', help='시험용 가짜 소리(구글 안 씀)')
    a = ap.parse_args()
    if not a.mock:
        get_key()
        try:
            subprocess.run(['ffmpeg', '-version'], capture_output=True, check=True)
        except Exception:
            sys.exit('ffmpeg가 없어요. PowerShell에서  winget install ffmpeg  후 창을 닫고 다시 열어 주세요.')
    script = json.load(open(os.path.join(ROOT, 'pv_script.json'), encoding='utf-8'))
    state_path = os.path.join(ROOT, 'tools', 'pv_timing.json')
    state = json.load(open(state_path, encoding='utf-8')) if os.path.exists(state_path) else {}
    for vid in a.voices.split(','):
        v = VOICES[vid]
        for key in (a.pages or sorted(script)):
            for mode in ('ko', 'en'):
                pcm, times = build_page(key, script[key], mode, v, a.mock)
                to_mp3(pcm, os.path.join(ROOT, 'audio', 'pv', '%s_%s_%s.mp3' % (key, mode, vid)))
                state.setdefault(vid, {}).setdefault(key, {})[mode] = [times[r['i']] for r in script[key]]
                print('완료', vid, key, mode, '%.0f초' % dur(pcm))
            json.dump(state, open(state_path, 'w', encoding='utf-8'))
    voices = [{'id': k, 'name': VOICES[k]['name']} for k in VOICES if k in state]
    open(os.path.join(ROOT, 'pv_audio.js'), 'w', encoding='utf-8').write(
        'window.PV_AUDIO = ' + json.dumps({'pad': int(PAD), 'voices': voices, 't': state}, ensure_ascii=False) + ';\n')
    print('끝. audio/pv 폴더와 pv_audio.js 를 사이트에 올리세요.')


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Offline translation sidecar using Argos Translate (MIT) with OPUS models (CC-BY-4.0)."""
import argparse, json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.environ.get('OPENCUT_TRANSLATE_PYENV', os.path.join(ROOT, 'asr', 'pyenv')))
# Native sentencepiece cannot open paths containing non-ASCII characters.
os.environ['ARGOS_PACKAGES_DIR'] = os.environ.get('OPENCUT_ARGOS_PACKAGES', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'packages'))
os.environ.setdefault('ARGOS_CHUNK_TYPE', 'MINISBD')
try:
    import argostranslate.translate as translate
except Exception as exc:
    print(json.dumps({'ok': False, 'error': 'argostranslate unavailable: ' + str(exc)}), file=sys.stderr)
    raise

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--text-file', required=True)
    ap.add_argument('--from', dest='src', default='zh')
    ap.add_argument('--to', dest='dst', default='en')
    ap.add_argument('--output', default='')
    args = ap.parse_args()
    with open(args.text_file, 'r', encoding='utf-8-sig') as f:
        text = f.read().strip()
    if not text:
        print(json.dumps({'ok': False, 'error': 'empty input'}, ensure_ascii=False))
        return 2
    try:
        result = translate.translate(text, args.src, args.dst)
    except Exception as exc:
        print(json.dumps({'ok': False, 'error': str(exc)}, ensure_ascii=False))
        return 1
    if args.output:
        with open(args.output, 'w', encoding='utf-8') as f:
            f.write(result)
    print(json.dumps({'ok': True, 'from': args.src, 'to': args.dst, 'input': text, 'output': result}, ensure_ascii=False))
    return 0

if __name__ == '__main__':
    sys.exit(main())

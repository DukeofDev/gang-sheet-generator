"""Run the browser smoke tests (Playwright + Chromium) against the local site.

Usage:  python3 e2e/run.py [name ...]      (no name = every script in e2e/smoke)
        E2E_VERBOSE=1 python3 e2e/run.py name   also prints what each script reports

Each script runs in a scratch folder (e2e/.work) that holds copies of the fixtures,
so screenshots and downloads never end up in the repository. A script fails when it
exits with an error or when its output reports a non-empty page error list.
"""
import glob, os, re, shutil, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
WORK = HERE / '.work'
PORT = 8765


def prepare_workspace():
    shutil.rmtree(WORK, ignore_errors=True)
    WORK.mkdir()
    for f in (HERE / 'fixtures').iterdir():
        shutil.copy(f, WORK / f.name)
    make_mix60(WORK / 'mix60')
    make_transparent(WORK / 'trans.png')


def make_mix60(folder):
    """60 small generated images of mixed sizes, for the bulk-import timing script."""
    from PIL import Image, ImageDraw
    import random
    rnd = random.Random(7)
    folder.mkdir()
    for i in range(60):
        w, h = rnd.randint(300, 1400), rnd.randint(300, 1400)
        img = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        for _ in range(6):
            x, y = rnd.randint(0, w // 2), rnd.randint(0, h // 2)
            d.ellipse([x, y, x + rnd.randint(40, w // 2), y + rnd.randint(40, h // 2)],
                      fill=(rnd.randint(0, 255), rnd.randint(0, 255), rnd.randint(0, 255), 255))
        img.save(folder / f'img{i:02d}.png')


def make_transparent(path):
    from PIL import Image, ImageDraw
    img = Image.new('RGBA', (400, 300), (0, 0, 0, 0))
    ImageDraw.Draw(img).ellipse([40, 40, 360, 260], fill=(220, 30, 90, 255))
    img.save(path)


def start_server():
    return subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def failed(output, code):
    """Scripts print their page errors as `errors [...]`; anything but an empty list is a failure."""
    if code != 0:
        return True
    return any(not re.search(r'\[\s*\]', line) for line in output.splitlines()
               if re.search(r'\b(errors|erreurs)\b', line, re.I))


def main(names):
    scripts = sorted(glob.glob(str(HERE / 'smoke' / '*.py')))
    if names:
        scripts = [s for s in scripts if Path(s).stem in names]
    prepare_workspace()
    server = start_server()
    time.sleep(1)
    bad = []
    try:
        for script in scripts:
            run = subprocess.run([sys.executable, '-I', script], cwd=WORK, capture_output=True, text=True, timeout=600)
            output = run.stdout + run.stderr
            status = 'FAIL' if failed(output, run.returncode) else 'ok  '
            print(status, Path(script).stem)
            if os.environ.get('E2E_VERBOSE'):
                print(output)
            if status == 'FAIL':
                bad.append(script)
                print(output[-1500:])
    finally:
        server.terminate()
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main(sys.argv[1:])

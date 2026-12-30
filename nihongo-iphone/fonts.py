"""글꼴에서 앱에 나오는 글자만 남긴다. python3 fonts.py 글꼴폴더 원래앱폴더"""
import pathlib, subprocess, sys
src, app = map(pathlib.Path, sys.argv[1:3])
here = pathlib.Path(__file__).parent
chars = set(map(chr, range(0x20, 0x7F))) | set(map(chr, range(0x3000, 0x3100))) | set(map(chr, range(0x3131, 0x3164)))
for d, pats in [(app / 'data/core', ['*.txt']), (app / 'views', ['**/*.ejs']), (app / 'src', ['**/*.js']), (app / 'public/js', ['**/*.js']), (here / 'src', ['*']), (here / 'views', ['**/*.ejs'])]:
    for p in pats:
        for f in d.glob(p):
            if f.is_file(): chars |= set(f.read_text('utf8'))
# 사용자가 적는 한글은 무엇이든 나올 수 있어 자주 쓰는 완성형 2,350자를 모두 남긴다
hangul = {bytes([a, b]).decode('euc-kr') for a in range(0xB0, 0xC9) for b in range(0xA1, 0xFF)}
(pathlib.Path('/tmp/chars.txt')).write_text(''.join(sorted(chars | hangul)), 'utf8')
jobs = []
for f, name in [('Jua-Regular', 'jua'), ('IBMPlexSansKR-Regular', 'plex-400'), ('IBMPlexSansKR-SemiBold', 'plex-600'), ('ZenMaruGothic-Medium', 'maru-500'), ('ZenMaruGothic-Bold', 'maru-700')]:
    jobs.append(subprocess.Popen([sys.executable, '-m', 'fontTools.subset', str(src / f'{f}.ttf'), '--text-file=/tmp/chars.txt', '--flavor=woff2', '--layout-features=*', f'--output-file={here}/fonts/{name}.woff2']))
sys.exit(max(j.wait() for j in jobs))

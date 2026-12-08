#!/usr/bin/env python3
"""캐릭터 그림(투명 배경 PNG)의 바깥 윤곽을 따서 달고나 도안 경로로 만든다.
ffmpeg 로 작게 줄이고 알파를 흐리게(수염·얇은 선 제거) → 이진화 → 가장 큰 덩어리의 바깥 테두리 추적
→ 부드럽게 → 점 줄이기 → src/shapes-data.js 로 저장.
사용: python3 tools/trace_shapes.py   (프로젝트 폴더에서)
"""
import json, math, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHAR_DIR = os.path.join(ROOT, 'app', 'assets', 'characters')
OUT = os.path.join(ROOT, 'app', 'src', 'shapes-data.js')
N = 220            # 작업 해상도
OPEN = {'kitty': 9, 'pochacco': 7}   # 이 반지름보다 얇은 부분(수염·머리털)을 깎아 낸다
SIGMA = {'kitty': 3.0, 'kuromi': 3.0, 'badtz_maru': 2.6, 'default': 3.4}   # 흐림 정도(클수록 단순한 윤곽)
FFMPEG = '/opt/homebrew/bin/ffmpeg'
IDS = ['kitty', 'my_melody', 'kuromi', 'cinnamoroll', 'pompompurin', 'pochacco', 'keroppi', 'badtz_maru', 'hangyodon']


def alpha_grid(path, sigma):
    raw = subprocess.run([FFMPEG, '-loglevel', 'error', '-i', path, '-vf',
                          f'format=rgba,scale={N}:{N},pad={N+20}:{N+20}:10:10:color=black@0,format=rgba,alphaextract,format=gray,gblur=sigma={sigma}',
                          '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True, check=True).stdout
    M = N + 20
    return [[raw[y * M + x] >= 110 for x in range(M)] for y in range(M)], M


def morph(g, M, r, grow):
    offs = [(dx, dy) for dy in range(-r, r + 1) for dx in range(-r, r + 1) if dx * dx + dy * dy <= r * r]
    out = [[False] * M for _ in range(M)]
    for y in range(M):
        for x in range(M):
            if grow:
                out[y][x] = any(0 <= y + dy < M and 0 <= x + dx < M and g[y + dy][x + dx] for dx, dy in offs)
            else:
                out[y][x] = all(0 <= y + dy < M and 0 <= x + dx < M and g[y + dy][x + dx] for dx, dy in offs)
    return out


def largest_component(g, M):
    seen = [[False] * M for _ in range(M)]
    best = []
    for y in range(M):
        for x in range(M):
            if g[y][x] and not seen[y][x]:
                comp, stack = [], [(x, y)]
                seen[y][x] = True
                while stack:
                    cx, cy = stack.pop(); comp.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < M and 0 <= ny < M and g[ny][nx] and not seen[ny][nx]:
                            seen[ny][nx] = True; stack.append((nx, ny))
                if len(comp) > len(best): best = comp
    keep = [[False] * M for _ in range(M)]
    for x, y in best: keep[y][x] = True
    return keep


def trace(g, M):
    """Moore 이웃 추적으로 바깥 테두리 픽셀 순서를 얻는다."""
    start = None
    for y in range(M):
        for x in range(M):
            if g[y][x]: start = (x, y); break
        if start: break
    nb = [(-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1)]
    pts, cur, back = [start], start, 0   # 시작점 왼쪽(빈칸)에서 들어옴
    for _ in range(M * M):
        found = False
        for i in range(8):
            d = (back + 1 + i) % 8
            nx, ny = cur[0] + nb[d][0], cur[1] + nb[d][1]
            if 0 <= nx < M and 0 <= ny < M and g[ny][nx]:
                back = (d + 4) % 8
                cur = (nx, ny); found = True; break
        if not found or cur == start: break
        pts.append(cur)
    return pts


def smooth(p, passes):
    n = len(p)
    for _ in range(passes):
        p = [((p[i - 1][0] + 2 * p[i][0] + p[(i + 1) % n][0]) / 4, (p[i - 1][1] + 2 * p[i][1] + p[(i + 1) % n][1]) / 4) for i in range(n)]
    return p


def rdp(p, eps):
    if len(p) < 3: return p
    a, b = p[0], p[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1
    md, mi = -1, 0
    for i in range(1, len(p) - 1):
        d = abs(dy * (p[i][0] - a[0]) - dx * (p[i][1] - a[1])) / L
        if d > md: md, mi = d, i
    if md <= eps: return [a, b]
    return rdp(p[:mi + 1], eps)[:-1] + rdp(p[mi:], eps)


def main():
    out = {}
    for cid in IDS:
        path = os.path.join(CHAR_DIR, cid + '.png')
        g, M = alpha_grid(path, SIGMA.get(cid, SIGMA['default']))
        if cid in OPEN: g = morph(morph(g, M, OPEN[cid], False), M, OPEN[cid], True)
        g = largest_component(g, M)
        p = smooth(trace(g, M), {'kitty': 30, 'pochacco': 10}.get(cid, 4))   # 수염·머리털 자국을 더 부드럽게
        half = len(p) // 2
        q = rdp(p[:half + 1], 0.45)[:-1] + rdp(p[half:] + [p[0]], 0.45)[:-1]
        out[cid] = [[round(x, 1), round(y, 1)] for x, y in q]
        print(cid, len(p), '->', len(q))
    with open(OUT, 'w') as f:
        f.write('/* tools/trace_shapes.py 가 캐릭터 그림 윤곽에서 자동으로 만든 경로(이미지 좌표). 손으로 고치지 말고 스크립트를 다시 돌릴 것. */\n')
        f.write('window.SD_TRACED = ' + json.dumps(out, separators=(',', ':')) + ';\n')


if __name__ == '__main__':
    main()

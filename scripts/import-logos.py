#!/usr/bin/env python3
"""AI가 그린 로고 그림을 앱에 넣을 작은 PNG로 — 색을 세 단계로 나누고 흰 바탕을 비웁니다.

사용: python3 scripts/import-logos.py 받은그림폴더 저장할폴더   (pip install numpy scipy pillow)

저장하는 PNG는 색 번호표(팔레트) 그림입니다: 0 투명, 1 진한 색, 2 중간 색, 3 연한 색, 4 흰색([흰 그림]만).
앱(src/lib/logo-symbol.ts)이 1~3을 손님이 고른 색으로 칠합니다. 파일 이름(id)은 그대로 둡니다.
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

SIZE = 1024
WHITE = 232
# 밝기가 이만큼도 차이 나지 않으면 같은 색
SAME = 18
# 앱이 색을 읽어 단계를 알아봅니다 — logo-symbol.ts 와 같아야 합니다
PALETTE = [0, 0, 0, 0, 0, 0, 96, 96, 96, 192, 192, 192, 255, 255, 255]


def levels(light: np.ndarray) -> np.ndarray:
    """밝기를 가장 잘 나누는 세 무리의 가운데 값. 색이 한두 가지뿐인 그림은 한두 개만"""
    count = np.bincount(light.astype(int), minlength=256).astype(float)
    size, total = np.concatenate([[0], count.cumsum()]), np.concatenate([[0], (count * np.arange(256)).cumsum()])

    def score(start, end):
        amount = size[end] - size[start]
        return np.divide((total[end] - total[start]) ** 2, amount, out=np.zeros_like(amount), where=amount > 0)

    first, second = np.triu_indices(256, 1)
    best = (score(np.zeros_like(first), first) + score(first, second) + score(second, np.full_like(first, 256))).argmax()
    centers: list[float] = []
    for start, end in ((0, first[best]), (first[best], second[best]), (second[best], 256)):
        amount = size[end] - size[start]
        # 한 색 안의 옅은 얼룩을 다른 색으로 나누지 않게, 가까운 무리는 앞 무리에 합칩니다
        if amount and (not centers or (total[end] - total[start]) / amount - centers[-1] >= SAME):
            centers.append((total[end] - total[start]) / amount)
    return np.array(centers)


def convert(source: Path, target: Path) -> str:
    image = np.asarray(Image.open(source).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float32)
    light = nd.median_filter(image @ np.array([0.299, 0.587, 0.114], np.float32), 3)
    white = nd.median_filter(image.min(2), 3) >= WHITE
    low, high = nd.minimum_filter(light, 3), nd.maximum_filter(light, 3)
    flat = high - low < 22
    ink = flat & ~white
    if ink.sum() < SIZE * SIZE * 0.02:
        return f'{source.stem}: 그림이 비었어요'
    centers = levels(light[ink][:: max(1, int(ink.sum() // 40_000))])

    # 1~3 = 색, 5 = 흰색, 0 = 아직 모름(테두리의 섞인 색). 모르는 곳은 가장 가까운 아는 곳을 따릅니다
    label = np.zeros((SIZE, SIZE), np.uint8)
    label[ink] = np.abs(light[ink][:, None] - centers).argmin(1) + 1
    label[flat & white] = 5
    thin = ~flat & (nd.maximum_filter(light, 7) - nd.minimum_filter(light, 7) > 60)
    label[thin & (light <= nd.minimum_filter(light, 5) + 2) & (light < (centers[:2].mean() if len(centers) > 1 else WHITE))] = 1
    label[thin & white & (light >= nd.maximum_filter(light, 5) - 2)] = 5
    label = label[tuple(nd.distance_transform_edt(label == 0, return_distances=False, return_indices=True))]

    # 아주 작은 얼룩은 둘레 색으로
    for value in (1, 2, 3, 5):
        parts, count = nd.label(label == value)
        area = np.bincount(parts.ravel(), minlength=count + 1)
        area[0] = SIZE * SIZE
        label[(area < 40)[parts]] = 0
    label = label[tuple(nd.distance_transform_edt(label == 0, return_distances=False, return_indices=True))]

    parts, _ = nd.label(label == 5)
    border = np.unique(np.concatenate([parts[0], parts[-1], parts[:, 0], parts[:, -1]]))
    outside = np.isin(parts, border[border > 0])
    keep = '-reverse-' in source.stem  # 흰색이 그림의 일부인 느낌은 이것 하나 (logo-prompts.ts)
    out = np.where(label == 5, 4 if keep else 0, label)
    out[outside] = 0

    rows, cols = np.flatnonzero(out.any(1)), np.flatnonzero(out.any(0))
    out = out[rows[0] : rows[-1] + 1, cols[0] : cols[-1] + 1]
    picture = Image.fromarray(out.astype(np.uint8), 'P')
    picture.putpalette(PALETTE)
    picture.save(target / f'{source.stem}.png', transparency=0, bits=4, optimize=True)
    return ''


def main() -> None:
    source, target = Path(sys.argv[1]), Path(sys.argv[2])
    target.mkdir(parents=True, exist_ok=True)
    files = sorted(row for row in source.iterdir() if row.suffix.lower() in {'.jpg', '.jpeg', '.png', '.webp'})
    with ProcessPoolExecutor() as pool:
        for problem in pool.map(convert, files, [target] * len(files)):
            if problem:
                print(problem)
    print(f'{len(list(target.glob("*.png")))}장')


if __name__ == '__main__':
    main()

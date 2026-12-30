"""Works out how a league's team pictures fall in Playoff Scenarios, and writes
Packages/Design/Sources/DesignCore/Falls.swift.

  python3 -m venv /tmp/falls && /tmp/falls/bin/pip install pymunk
  /tmp/falls/bin/python ios/scripts/falls.py            writes the drops in SEEDS
  /tmp/falls/bin/python ios/scripts/falls.py 12 1500    tries 1500 drops of 12 teams, and names the best

A drop is rounded squares falling loose onto a floor, where the trophy stands in a square of its own: they tip, roll and come to
rest on each other. Few are good: soon still, no name tipped too far to read, both sides about as high, somebody on top of the
trophy, and room left at the card's edges. SEEDS were picked by eye from those.
"""
import math, random, sys
from multiprocessing import Pool
from pathlib import Path

import pymunk

WIDTH, TOP = 310, 170  # points: how wide they may lie, and what shows of the card over the floor
SIZES = {4: 60, 6: 54, 8: 49, 10: 46, 12: 41, 14: 40, 16: 38, 18: 35, 20: 31}
TROPHY = 70  # the side of the trophy's square, which stands on the floor in the middle
SEEDS = {4: 1043, 6: 1251, 8: 1156, 10: 2340, 12: 17062, 14: 4130, 16: 46, 18: 34, 20: 289}
LENGTH, STEP, KEEP = 1.5, 1 / 480, 4
NEAR, TIPPED, STOP = 7, 11, 0.1  # points, degrees and seconds: how close to its place it goes straight there, and how fast
ROLL, SLIDE = 20, 10  # how much what touches something is held back, turning and going across


def drop(job):
    count, seed = job
    rnd, space = random.Random(seed * 1000 + count), pymunk.Space()
    space.gravity, space.iterations, space.collision_slop = (0, -2900), 20, 0.05

    def still(shape, friction):
        shape.friction, shape.elasticity = friction, 0.22
        space.add(shape)

    still(pymunk.Segment(space.static_body, (-WIDTH, -4), (WIDTH, -4), 4), 0.9)
    for side in (-1, 1):
        still(pymunk.Segment(space.static_body, (side * (WIDTH / 2 + 66), -10), (side * (WIDTH / 2 + 66), 900), 6), 0.2)
    corner, flat = TROPHY * 0.3, TROPHY * 0.2
    still(pymunk.Poly(space.static_body, [(x * flat, TROPHY / 2 + y * flat) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], radius=corner), 0.7)

    base = SIZES[count]
    sizes = [base * 1.2] + [base * rnd.uniform(0.86, 1.12) for _ in range(count - 1)]
    order = list(range(1, count))
    # Yours is the largest, and lies low.
    order.insert(rnd.randrange(0, max(1, count // 3)), 0)
    mean = sum(sizes) / count
    # The first of them land beside the trophy, from it outward, and the rest on top, in a heap.
    beside = rnd.choice([2, 4, 4, 6]) if count > 6 else 2
    first, bodies = rnd.choice((-1, 1)), []
    over = max(1, count - beside)
    spread = rnd.uniform(0.35, 1) * (WIDTH / 2 - mean)
    slots = [(2 * (j + 0.5) / over - 1) * spread for j in range(over)]
    rnd.shuffle(slots)
    for k, index in enumerate(order):
        size = sizes[index]
        mass = size * size / 1000
        body = pymunk.Body(mass, pymunk.moment_for_box(mass, (size, size)) * 1.6)
        if k < beside:
            across = first * (1 if k % 2 else -1) * (TROPHY / 2 + 2 + mean * (k // 2 * 1.04 + 0.52) + rnd.uniform(-1, 5))
        else:
            across = slots[k - beside] + rnd.uniform(-9, 9)
        edge = WIDTH / 2 - size * 0.52
        body.position = (min(edge, max(-edge, across)), TOP + size * 0.75)
        body.angle, body.angular_velocity, body.velocity = math.radians(rnd.uniform(-14, 14)), rnd.uniform(-1.5, 1.5), (rnd.uniform(-25, 25), -200)
        corner = size * 0.27
        half = size / 2 - corner
        shape = pymunk.Poly(body, [(-half, -half), (half, -half), (half, half), (-half, half)], radius=corner)
        shape.friction, shape.elasticity = 1.3, 0.12
        bodies.append((body, shape, 0.04 + 0.46 * (k / max(1, count - 1)) ** 0.8 + rnd.uniform(0, 0.03)))

    track, falling = [[] for _ in bodies], set()
    for step in range(round(LENGTH / STEP) + 1):
        time = step * STEP
        for k, (body, shape, start) in enumerate(bodies):
            if k not in falling and time >= start:
                space.add(body, shape)
                falling.add(k)
            if step % KEEP == 0:
                track[k].append((time, body.position.x, body.position.y, math.degrees(body.angle)))
            if k in falling:
                touching = []
                body.each_arbiter(touching.append)
                if touching:
                    body.angular_velocity *= math.exp(-STEP * ROLL)
                    body.velocity = (body.velocity.x * math.exp(-STEP * SLIDE), body.velocity.y)
        space.step(STEP)

    track = [settle(t) for t in track]
    # A square looks the same after a quarter turn, so one that rolls over starts turned, and its name ends upright.
    track = [[(*p[:3], p[3] - 90 * round(t[-1][3] / 90)) for p in t] for t in track]
    ends = [t[-1] for t in track]
    rest = max(p[0] for t, e in zip(track, ends) for p in t if math.hypot(p[1] - e[1], p[2] - e[2]) > 1 or abs(p[3] - e[3]) > 1.6)
    tips, tops = [abs(e[3]) for e in ends], [e[2] + sizes[i] / 2 for e, i in zip(ends, order)]
    left, right = (max([t for t, e in zip(tops, ends) if e[1] * side > 0], default=0) for side in (-1, 1))
    heavier = abs(sum(e[1] > 0 for e in ends) - count / 2)
    wide = max(abs(e[1]) + sizes[i] / 2 for e, i in zip(ends, order))
    back = max(sways(t, rest) for t in track)
    calm = back < 1 and max(math.hypot(*b.velocity) for b, _, _ in bodies) < 15 and rest <= (0.97 if count < 14 else 1.15)
    good = calm and max(tips) < (34 if count < 14 else 41 if count < 20 else 45) and max(tops) < (152 if count < 14 else 158) and wide <= WIDTH / 2 + 4 and heavier <= (1 if count < 14 else 2)
    score = rest * 4 + max(tips) / 40 - 1.4 * sum(4 < t < 20 for t in tips) / count + abs(left - right) / 60 - 0.5 * any(e[2] > TROPHY and abs(e[1]) < TROPHY / 2 for e in ends)
    # Yours first, then as they fall, so that the last can be left out and nothing lies on air.
    own = order.index(0)
    kept = [own] + [k for k in range(count) if k != own]
    return (score if good else math.inf), seed, rest, [(sizes[order[k]], thin(track[k], rest)) for k in kept]


def settle(track):
    """Once it's about where it will lie, it goes straight there and stops, without the last sway and nudges of the pile."""
    end = track[-1]
    near = max([k for k, p in enumerate(track) if math.hypot(p[1] - end[1], p[2] - end[2]) > NEAR or abs(p[3] - end[3]) > TIPPED], default=0)
    begin = track[near]
    left = [1 - min(1, (p[0] - begin[0]) / STOP) for p in track]
    return [p if k <= near else (p[0], *(e + (b - e) * left[k] ** 3 for b, e in zip(begin[1:], end[1:]))) for k, p in enumerate(track)]


def sways(track, rest):
    """How far it goes away from its place again in the last 0.3 seconds, after it was nearly there."""
    off = [math.hypot(p[1] - track[-1][1], p[2] - track[-1][2]) for p in track if rest - 0.3 <= p[0] <= rest]
    return max((b - a for k, a in enumerate(off) if a < NEAR for b in off[k:]), default=0)


def thin(track, rest):
    """Only the points a straight line between its neighbors would miss."""
    end = track[-1]
    points = [p for p in track if p[0] <= rest + 0.02] + [(rest + 0.05, *end[1:])]
    begin = next(k for k, p in enumerate(points) if p[1:] != points[0][1:]) - 1
    points = points[max(0, begin) :]

    def split(a, b):
        worst, at = 0, None
        for k in range(a + 1, b):
            share = (points[k][0] - points[a][0]) / (points[b][0] - points[a][0])
            miss = max(abs(points[k][i] - points[a][i] - (points[b][i] - points[a][i]) * share) * (0.6 if i == 3 else 1) for i in (1, 2, 3))
            if miss > worst:
                worst, at = miss, k
        return split(a, at) + split(at, b) if worst > 0.5 else [points[b]]

    return [points[0]] + split(0, len(points) - 1)


def write(falls):
    def piece(size, points):
        return f"{size:.0f} " + " ".join(f"{t * 1000:.0f},{x:.1f},{y:.1f},{a:.0f}" for t, x, y, a in points)

    out = ["// Written by scripts/falls.py. Don't change it by hand.", "", "extension Fall {",
           "  /// By how many teams there are, a line each: its side, then where it is (thousandths of a second, across from the middle, up from",
           "  /// the floor, degrees).", "  static let recorded: [Int: String] = ["]
    for count, pieces in falls.items():
        out += [f'    {count}: """'] + ["      " + piece(*p) for p in pieces] + ['      """,']
    out += ["  ]", "}", ""]
    path = Path(__file__).parent.parent / "Packages/Design/Sources/DesignCore/Falls.swift"
    path.write_text("\n".join(out))
    print(path, path.stat().st_size, "bytes")


if __name__ == "__main__":
    with Pool() as pool:
        if len(sys.argv) > 2:
            count = int(sys.argv[1])
            found = sorted(pool.map(drop, [(count, seed) for seed in range(int(sys.argv[2]))], chunksize=10), key=lambda f: f[0])
            for score, seed, rest, _ in found[:8]:
                print(f"seed {seed}: still at {rest:.2f} s, score {score:.2f}")
        else:
            write({job[0]: found[3] for job, found in zip(SEEDS.items(), pool.map(drop, SEEDS.items()))})

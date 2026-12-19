// Endless-runner rules. Pure state: the three.js world only reads it.
// World axes: the player stands at z = 0 and faces -z; obstacles spawn far ahead (negative z)
// and move toward +z at `speed` metres per second.

export const CFG = {
  startSpeed: 10,
  maxSpeed: 24,
  accel: 0.14,          // m/s gained per second
  gravity: 26,
  jumpVelocity: 10.5,   // ~0.8 s in the air, apex ~2.1 m
  lives: 3,
  invulnerable: 1.5,    // seconds after a hit
  hitGrace: 0.16,       // a jump this soon after touching an obstacle still saves you (camera latency)
  jumpBuffer: 0.15,     // a jump pressed just before landing is kept
  hitboxShrink: 0.8,
  playerHalfDepth: 0.35,
  spawnAhead: 95,
  despawnBehind: 3,     // remove passed obstacles before they sweep past the camera
  giftPoints: 50,
  // Ducking: overhead garlands must be passed crouched; jumping into them is a hit.
  standHeight: 2.2,
  duckHeight: 1.1,
  duckTap: 0.6,         // seconds a one-shot duck (swipe) lasts
  duckFallGravity: 3,   // ducking in the air pulls Santa down faster
  archFrom: 120,        // metres before the first garland appears
  archChance: 0.3,
  // Lanes: three lanes across the road (-1 left, 0 middle, 1 right).
  laneWidth: 2,
  laneSpeed: 14,        // m/s sideways, so one lane takes ~0.15 s
  laneHit: 0.85,        // |player x - obstacle lane x| below this = same lane
  towerFrom: 200,       // metres before the first gift tower (too tall to jump: change lane)
  towerChance: 0.25,
  // Power-ups (single player only): a star doubles every point for a while, a heart gives a life back.
  powerFrom: 150,       // metres before the first power-up
  powerChance: 0.2,     // chance per obstacle gap, once the spacing below has passed
  powerGap: 220,        // at least this many metres between two power-ups
  starTime: 8,          // seconds of double points
  starMult: 2,
  maxLives: 3,
  // Versus (2 players): a timed race. A hit costs points and a short stumble instead of a life.
  versusTime: 90,       // seconds
  hitPenalty: 100,      // points
  stumbleTime: 1.0,     // seconds running slower after a hit
  stumbleSpeed: 0.5,    // fraction of speed while stumbling
};

export const OBSTACLES = {
  snowman: { h: 1.5, d: 0.9 },
  gifts:   { h: 1.2, d: 1.0 },
  sled:    { h: 0.9, d: 1.6 },
  // Overhead garland across the road: anything taller than `bottom` hits it.
  arch:    { h: 0, d: 0.8, high: true, bottom: 1.35 },
  // Giant gift tower: too tall to jump, the only way past is another lane.
  tower:   { h: 3.2, d: 1.1, tall: true },
};
export const LANES = [-1, 0, 1];
export const laneX = (lane) => lane * CFG.laneWidth;
const LOW_TYPES = ['snowman', 'gifts', 'sled'];

/** Small deterministic RNG so tests and replays are repeatable. */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function createGame({ seed = Date.now(), spawn = true, versus = false, arches = true, towers = true } = {}) {
  return {
    arches,
    towers,
    laneChanges: 0,
    rand: rng(seed),
    spawn,
    versus,
    hits: 0,
    stumble: 0,
    t: 0,
    speed: CFG.startSpeed,
    dist: 0,
    gifts: 0,
    lives: CFG.lives,
    jumps: 0,
    saves: 0,
    bonus: 0,            // extra points from the star (score = distance + gifts + bonus)
    star: 0,             // seconds of double points left
    stars: 0,
    hearts: 0,
    nextPowerAt: CFG.powerFrom,
    player: { y: 0, vy: 0, onGround: true, airTime: 0, duckHold: false, duckTimer: 0, ducking: false, lane: 0, x: 0 },
    ducks: 0,
    obstacles: [],
    pickups: [],
    nextId: 1,
    nextSpawnZ: -40,     // first obstacle well ahead so the player can settle
    invulnerable: 0,
    pendingHit: null,
    bufferedJump: 0,
    over: false,
    events: [],
  };
}

export const score = (g) => Math.max(0,
  Math.floor(g.dist) + g.gifts * CFG.giftPoints + Math.floor(g.bonus) - (g.versus ? g.hits * CFG.hitPenalty : 0));

/** Current score multiplier (2 while a star is active). */
export const multiplier = (g) => (g.star > 0 ? CFG.starMult : 1);

/** Current running speed: the ramped speed, slowed down for a moment after a stumble (versus). */
export const runSpeed = (g) => g.speed * (g.stumble > 0 ? CFG.stumbleSpeed : 1);

/** Seconds left in a versus race (Infinity in single player). */
export const timeLeft = (g) => (g.versus ? Math.max(0, CFG.versusTime - g.t) : Infinity);

/** Request a jump. Returns true if Santa left the ground (or a pending hit was cancelled). */
export function jump(g) {
  if (g.over) return false;
  g.jumps++;
  if (g.pendingHit && !g.pendingHit.obstacle.high && !g.pendingHit.obstacle.tall) {
    // The player reacted, just late because of camera latency: forgive it.
    g.pendingHit.obstacle.cleared = true;
    g.pendingHit = null;
    g.saves++;
    launch(g);
    g.events.push({ type: 'save' });
    return true;
  }
  if (g.player.onGround) {
    launch(g);
    return true;
  }
  g.bufferedJump = CFG.jumpBuffer;
  return false;
}

function launch(g) {
  const p = g.player;
  p.vy = CFG.jumpVelocity;
  p.onGround = false;
  p.airTime = 0;
  g.events.push({ type: 'jump' });
}

/**
 * Hold (on = true) or release a duck. Feeding the same value every frame is fine; only the
 * start of a duck counts. A duck that starts just after touching a garland still saves you.
 */
export function setDuck(g, on) {
  const p = g.player;
  p.duckHold = !!on;
  updateDucking(g);
}

/** One-shot duck for a swipe: stays down for CFG.duckTap seconds. */
export function duckTap(g) {
  g.player.duckTimer = CFG.duckTap;
  updateDucking(g);
}

function updateDucking(g) {
  const p = g.player;
  const was = p.ducking;
  p.ducking = !g.over && (p.duckHold || p.duckTimer > 0);
  if (p.ducking && !was) {
    g.ducks++;
    g.events.push({ type: 'duck' });
    if (g.pendingHit?.obstacle.high && playerTop(g) < g.pendingHit.obstacle.bottom) {
      g.pendingHit.obstacle.cleared = true;
      g.pendingHit = null;
      g.saves++;
      g.events.push({ type: 'save' });
    }
  }
}

/** Move to a lane (-1, 0, 1). A change that starts just after touching a tower still saves you. */
export function setLane(g, lane) {
  const p = g.player;
  lane = Math.max(-1, Math.min(1, Math.round(lane)));
  if (g.over || lane === p.lane) return false;
  p.lane = lane;
  g.laneChanges++;
  g.events.push({ type: 'lane', lane });
  const o = g.pendingHit?.obstacle;
  if (o && !o.lanes.includes(lane)) {
    o.cleared = true;
    g.pendingHit = null;
    g.saves++;
    g.events.push({ type: 'save' });
  }
  return true;
}

/** Step one lane left (-1) or right (+1). */
export const moveLane = (g, dir) => setLane(g, g.player.lane + dir);

const inLane = (g, lanes) => lanes.some((l) => Math.abs(g.player.x - laneX(l)) < CFG.laneHit);

const playerTop = (g) => g.player.y + (g.player.ducking ? CFG.duckHeight : CFG.standHeight);

/** Minimum seconds between obstacles: generous at the start, tighter as speed climbs. */
export function gapSeconds(speed) {
  const k = (speed - CFG.startSpeed) / (CFG.maxSpeed - CFG.startSpeed);
  return 1.9 - 0.75 * Math.max(0, Math.min(1, k));
}

function spawnAhead(g) {
  while (g.nextSpawnZ > -CFG.spawnAhead) {
    const z = g.nextSpawnZ;
    const at = g.dist - z; // distance into the run where this obstacle will be met
    const pick = (arr) => arr[Math.floor(g.rand() * arr.length)];
    let type, lanes;
    if (g.arches && at > CFG.archFrom && g.rand() < CFG.archChance) {
      type = 'arch'; lanes = LANES;                       // spans the whole road: duck
    } else if (g.towers && at > CFG.towerFrom && g.rand() < CFG.towerChance) {
      type = 'tower';                                    // 1 or 2 lanes, always one free
      const free = pick(LANES);
      lanes = LANES.filter((l) => l !== free);
      if (g.rand() < 0.5) lanes = [pick(lanes)];
    } else {
      type = pick(LOW_TYPES);                            // low: all 3 lanes, or 2 lanes
      lanes = g.rand() < 0.55 ? LANES : (g.rand() < 0.5 ? [-1, 0] : [0, 1]);
    }
    g.obstacles.push({ id: g.nextId++, type, z, lanes, ...OBSTACLES[type], cleared: false, hit: false });

    const gap = g.speed * (gapSeconds(g.speed) + g.rand() * 0.9);
    // Gifts: an arc over a low obstacle (rewards a good jump), a low row under a garland
    // (rewards ducking), a row in a tower's free lane, or a row on the ground after it.
    const add = (lane, dz, y, kind = 'gift') => g.pickups.push({ id: g.nextId++, z: z + dz, y, lane, kind });
    // Power-ups float alone in the open stretch between two obstacles, in any lane. A heart
    // only shows up while a life is missing; otherwise it is a star. Never in versus.
    if (!g.versus && at >= g.nextPowerAt && g.rand() < CFG.powerChance) {
      g.nextPowerAt = at + CFG.powerGap;
      add(pick(LANES), -gap * 0.5, 0.9, g.lives < CFG.maxLives && g.rand() < 0.6 ? 'heart' : 'star');
      g.nextSpawnZ = z - gap;
      continue;
    }
    const r = g.rand();
    if (type === 'arch') {
      const lane = pick(LANES);
      if (r < 0.7) for (let i = -1; i <= 1; i++) add(lane, i * 1.4, 0.55);
    } else if (type === 'tower') {
      const lane = pick(LANES.filter((l) => !lanes.includes(l)));
      for (let i = -1; i <= 1; i++) add(lane, i * 1.6, 0.7);
    } else if (r < 0.45) {
      const lane = pick(lanes);
      for (let i = -1; i <= 1; i++) add(lane, i * 1.4, 2.3 - Math.abs(i) * 0.5);
    } else if (r < 0.8) {
      const lane = pick(LANES);
      for (let i = 0; i < 3; i++) add(lane, -gap * 0.45 + i * 1.6, 0.7);
    }
    g.nextSpawnZ = z - gap;
  }
}

/** Advance the simulation. Events accumulate in g.events until the caller drains them. */
export function step(g, dt) {
  if (g.over) return g;
  g.t += dt;
  g.speed = Math.min(CFG.maxSpeed, g.speed + CFG.accel * dt);
  g.stumble = Math.max(0, g.stumble - dt);
  const dz = runSpeed(g) * dt;
  g.dist += dz;
  g.invulnerable = Math.max(0, g.invulnerable - dt);
  g.bufferedJump = Math.max(0, g.bufferedJump - dt);
  if (g.star > 0) {
    g.bonus += dz * (CFG.starMult - 1);
    g.star = Math.max(0, g.star - dt);
    if (g.star === 0) g.events.push({ type: 'starEnd' });
  }

  // Player physics
  const p = g.player;
  if (p.duckTimer > 0) { p.duckTimer = Math.max(0, p.duckTimer - dt); updateDucking(g); }
  if (!p.onGround) {
    p.airTime += dt;
    p.vy -= CFG.gravity * (p.ducking ? CFG.duckFallGravity : 1) * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
      p.onGround = true;
      g.events.push({ type: 'land' });
      if (g.bufferedJump > 0) { g.bufferedJump = 0; launch(g); }
    }
  }

  // Slide toward the chosen lane
  const tx = laneX(p.lane);
  const sx = CFG.laneSpeed * dt;
  p.x = Math.abs(tx - p.x) <= sx ? tx : p.x + Math.sign(tx - p.x) * sx;

  // Move the world
  for (const o of g.obstacles) o.z += dz;
  for (const k of g.pickups) k.z += dz;
  if (g.spawn) {
    g.nextSpawnZ += dz;
    spawnAhead(g);
  }

  // Collisions
  for (const o of g.obstacles) {
    if (o.cleared || o.hit) continue;
    const reach = (o.d / 2) * CFG.hitboxShrink + CFG.playerHalfDepth;
    if (o.z > reach) { o.cleared = true; continue; } // passed safely
    const tall = o.high ? playerTop(g) > o.bottom : p.y < o.h * CFG.hitboxShrink;
    const overlapping = Math.abs(o.z) < reach && tall && inLane(g, o.lanes);
    if (overlapping && !g.pendingHit) {
      if (g.invulnerable > 0) { o.cleared = true; continue; }
      g.pendingHit = { obstacle: o, timer: CFG.hitGrace };
    }
  }
  if (g.pendingHit) {
    g.pendingHit.timer -= dt;
    if (g.pendingHit.timer <= 0) {
      g.pendingHit.obstacle.hit = true;
      g.pendingHit = null;
      g.hits++;
      g.invulnerable = CFG.invulnerable;
      g.events.push({ type: 'hit' });
      if (g.versus) g.stumble = CFG.stumbleTime;
      else g.lives--;
      if (!g.versus && g.lives <= 0) {
        g.over = true;
        g.events.push({ type: 'over' });
      }
    }
  }

  for (const k of g.pickups) {
    if (k.taken) continue;
    const mid = p.y + (p.ducking ? 0.5 : 0.9);
    if (Math.abs(k.z) < 0.8 && Math.abs(mid - k.y) < (p.ducking ? 0.7 : 1.0) && inLane(g, [k.lane ?? 0])) {
      k.taken = true;
      collect(g, k);
    }
  }

  if (g.versus && g.t >= CFG.versusTime) {
    g.over = true;
    g.events.push({ type: 'over' });
  }

  g.obstacles = g.obstacles.filter((o) => o.z < CFG.despawnBehind);
  g.pickups = g.pickups.filter((k) => !k.taken && k.z < CFG.despawnBehind);
  return g;
}

function collect(g, k) {
  if (k.kind === 'star') {
    g.stars++;
    g.star = CFG.starTime;              // another star refreshes the timer
    g.events.push({ type: 'star', id: k.id });
  } else if (k.kind === 'heart') {
    g.hearts++;
    const gained = g.lives < CFG.maxLives;
    if (gained) g.lives++;
    else g.bonus += CFG.giftPoints * multiplier(g); // already full: worth a gift instead
    g.events.push({ type: 'heart', id: k.id, gained });
  } else {
    g.gifts++;
    g.bonus += CFG.giftPoints * (multiplier(g) - 1);
    g.events.push({ type: 'gift', id: k.id });
  }
}

/** Take and clear the pending events (jump, save, land, gift, star, starEnd, heart, hit, over). */
export const drainEvents = (g) => g.events.splice(0);

/**
 * The nearest obstacle in the player's lane that is not yet passed:
 * { t: seconds until it arrives, high (duck), tall (change lane), free: nearest open lane }.
 * Obstacles in other lanes are ignored. { t: Infinity } when the lane is clear.
 */
export function nextObstacle(g) {
  let best = { t: Infinity, high: false, tall: false, free: null };
  const lane = g.player.lane;
  for (const o of g.obstacles) {
    // Still counts while the player is underneath it; `cleared` is set once it is fully passed.
    if (o.cleared || o.hit || !o.lanes.includes(lane)) continue;
    const t = Math.max(0, -o.z / runSpeed(g));
    if (t < best.t) {
      const open = LANES.filter((l) => !o.lanes.includes(l)).sort((a, b) => Math.abs(a - lane) - Math.abs(b - lane));
      best = { t, high: !!o.high, tall: !!o.tall, free: open[0] ?? null };
    }
  }
  return best;
}

/** Seconds until the nearest obstacle still ahead reaches the player, or Infinity. */
export const nextThreat = (g) => nextObstacle(g).t;

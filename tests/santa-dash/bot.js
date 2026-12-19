import { jump, setDuck, setLane, nextObstacle } from '../../src/games/santa-dash/game.js';

/** A good player: jumps low obstacles, crouches under garlands, sidesteps gift towers. */
export function play(g) {
  const next = nextObstacle(g);
  if (next.tall) {
    setDuck(g, false);
    if (next.t < 0.6) setLane(g, next.free);
  } else if (next.high) {
    setDuck(g, next.t < 0.3);
  } else {
    setDuck(g, false);
    if (next.t < 0.25 && g.player.onGround) jump(g);
  }
}

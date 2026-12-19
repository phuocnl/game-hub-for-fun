// Site-root URL, so shared assets (models, wasm) resolve the same from the hub and from any game page,
// in dev and in a build deployed under a sub-path. Each page declares its depth with
// <meta name="hub-root" content="../../">; the hub page itself omits it.
const rel = document.querySelector('meta[name="hub-root"]')?.content ?? './';

export const ROOT = new URL(rel, document.baseURI).href;

/** Absolute URL of a file served from public/, e.g. asset('models/x.task'). */
export const asset = (path) => new URL(path, ROOT).href;

/** URL of the hub page. */
export const HUB_URL = ROOT;

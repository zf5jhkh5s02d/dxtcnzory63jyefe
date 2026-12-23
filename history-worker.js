// Reads and colors the blocks of data/cda/history/<tile>.bin (made by build_history.py) away from the page, which stays smooth
const SIZE = 512, PIXELS = SIZE * SIZE, KEEP = 40;
const blocks = new Map();                  // the last used go last

// a block, kept as the number of disturbances before each pixel, and the disturbances one after the other
async function read({ url, first, end }) {
  const r = await fetch(url, { headers: { Range: `bytes=${first}-${end - 1}` } });
  if (r.status !== 206) throw new Error(`${r.status} ${r.statusText}`);
  const data = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  const from = new Uint32Array(PIXELS + 1);
  for (let i = 0; i < PIXELS; i++) from[i + 1] = from[i] + data[i];
  const n = from[PIXELS], list = new Uint16Array(n);
  for (let i = 0; i < n; i++) list[i] = data[PIXELS + i] * 16 + data[PIXELS + n + i];
  return { from, list };
}
function block(job) {
  const key = `${job.url} ${job.first}`, b = blocks.get(key) ?? read(job);
  blocks.delete(key);
  blocks.set(key, b);
  b.catch(() => blocks.delete(key));
  if (blocks.size > KEEP) blocks.delete(blocks.keys().next().value);
  return b;
}
// colors: red, green, blue, opacity by (year - 1984) * 16 + agent class; opacity 0 = not shown
function paint({ from, list }, { colors }) {
  const out = new Uint8Array(PIXELS * 4), pixels = new Uint32Array(out.buffer), color = new Uint32Array(colors.buffer);
  for (let i = 0; i < PIXELS; i++) {
    // the newest one shows, without those that have no color: outside the years shown, switched off or without an agent
    let k = from[i + 1] - 1;
    while (k >= from[i] && !color[list[k]]) k--;
    if (k >= from[i]) pixels[i] = color[list[k]];
  }
  return out;
}
onmessage = async ({ data: job }) => {
  try {
    const b = await block(job);
    if (job.pixel === undefined) {
      const out = paint(b, job);
      postMessage({ id: job.id, out }, [out.buffer]);
    } else postMessage({ id: job.id, out: b.list.slice(b.from[job.pixel], b.from[job.pixel + 1]) });
  } catch (err) {
    postMessage({ id: job.id, error: String(err.message ?? err) });
  }
};

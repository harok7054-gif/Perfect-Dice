/* Local, periodic albedo tiles. Lighting and reflections belong to the scene. */
const size = 512;
const turn = Math.PI * 2;
const tileCache = new Map();

function randomStream(seed) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function wrap(index, length) {
  const remainder = index % length;
  return remainder < 0 ? remainder + length : remainder;
}

// Sample a smoothly interpolated 2D field that wraps in both directions.
// Coordinates are in tile pixels even if the grid is stretched along the grain.
function noiseField(columns, rows, random) {
  const samples = Float32Array.from(
    { length: columns * rows },
    () => random() * 2 - 1,
  );
  return (x, y) => {
    const gx = (x * columns) / size;
    const gy = (y * rows) / size;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const column = wrap(ix, columns);
    const nextColumn = (column + 1) % columns;
    const row = wrap(iy, rows) * columns;
    const nextRow = ((row / columns + 1) % rows) * columns;
    const dx = gx - ix;
    const dy = gy - iy;
    const u = dx * dx * (3 - 2 * dx);
    const v = dy * dy * (3 - 2 * dy);
    const a = samples[row + column] * (1 - u) + samples[row + nextColumn] * u;
    const b =
      samples[nextRow + column] * (1 - u) + samples[nextRow + nextColumn] * u;
    return a * (1 - v) + b * v;
  };
}

// Paint individual albedo pixels while reusing one color buffer for the tile.
function raster(context, sample) {
  const pixels = context.createImageData(size, size);
  const rgb = new Float32Array(3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      sample(x, y, rgb);
      const i = (y * size + x) * 4;
      pixels.data[i] = rgb[0];
      pixels.data[i + 1] = rgb[1];
      pixels.data[i + 2] = rgb[2];
      pixels.data[i + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
}

function tone(rgb, red, green, blue, shade, redGain = 1, blueGain = 1) {
  rgb[0] = red + shade * redGain;
  rgb[1] = green + shade;
  rgb[2] = blue + shade * blueGain;
}

// Draw clipped features on the opposing tile edge as well.
function wrappedMark(context, x, y, reach, paint) {
  const offsetX = x < reach ? size : x > size - reach ? -size : 0;
  const offsetY = y < reach ? size : y > size - reach ? -size : 0;
  paint(context, x, y);
  if (offsetX) paint(context, x + offsetX, y);
  if (offsetY) paint(context, x, y + offsetY);
  if (offsetX && offsetY) paint(context, x + offsetX, y + offsetY);
}

function walnut(context, random) {
  const waviness = noiseField(3, 7, random);
  const broadGrain = noiseField(3, 22, random);
  const rings = noiseField(5, 103, random);
  const openPores = noiseField(38, 250, random);
  const fibers = noiseField(22, 380, random);
  raster(context, (x, y, rgb) => {
    const grainY =
      y + 12 * waviness(x, y) + 3.5 * Math.sin((turn * (x + y)) / size);
    const ring = rings(x, grainY);
    const pore = Math.max(0, openPores(x, grainY) - 0.35);
    const shade =
      14 * broadGrain(x, grainY) +
      13 * ring -
      19 * Math.max(0, -ring - 0.14) -
      32 * pore +
      6 * fibers(x, grainY) +
      4 * (random() - 0.5);
    tone(rgb, 130, 84, 54, shade, 1.25, 0.68);
  });
}

// Run long pores along the length of three joined oak boards. The grain and
// joints meet across tile boundaries, including on wide desktop screens.
function oakTable(context, random) {
  const figure = noiseField(2, 8, random);
  const growth = noiseField(4, 93, random);
  const pores = noiseField(30, 232, random);
  const fibers = noiseField(39, 400, random);
  const boards = [2.3, -3.5, 0.7];
  raster(context, (x, y, rgb) => {
    const undulation = figure(x, y);
    const h = y + 9 * undulation + 1.5 * Math.sin((turn * x) / size);
    const line = growth(x, h);
    const pore = Math.max(0, pores(x, h) - 0.16);
    const plank = (y * boards.length) / size;
    const joint = (Math.min(plank % 1, 1 - (plank % 1)) * size) / boards.length;
    const shade =
      boards[Math.floor(plank)] +
      6 * undulation +
      13 * line -
      23 * pore +
      4 * fibers(x, h) +
      5 * (random() - 0.5) -
      23 * Math.exp(-2.7 * joint) +
      5 * Math.exp(-2 * (joint - 2) ** 2);
    tone(rgb, 185, 132, 80, shade, 1.14, 0.79);
  });
}

function neoprene(context, random) {
  const weaveVariation = noiseField(39, 47, random);
  const yarnWidths = noiseField(13, 12, random);
  raster(context, (x, y, rgb) => {
    const thread = x / 8 + yarnWidths(x, y) * 0.12;
    const course = y / 8 + 0.3 * Math.cos(turn * thread);
    const valley = (1 - Math.cos(turn * course)) / 2;
    const loop = Math.cos(turn * (2 * thread + Math.sin(turn * course) * 0.22));
    const shade =
      4.5 * loop -
      6 * valley +
      4.2 * weaveVariation(x, y) +
      (random() - 0.5) * 7;
    tone(rgb, 51, 62, 68, shade);
  });
}

function felt(context, random, red = false) {
  const nap = noiseField(61, 55, random);
  const dye = noiseField(7, 9, random);
  raster(context, (x, y, rgb) => {
    const shade = 3.6 * dye(x, y) + 4 * nap(x, y) + (random() - 0.5) * 21;
    if (red) tone(rgb, 165, 46, 48, shade, 1.12, 0.8);
    else tone(rgb, 57, 105, 94, shade, 0.77, 0.88);
  });
  // Short, scattered fibers give the pile a broken sheen rather than a weave.
  context.lineCap = "round";
  const light = red ? "rgba(239,149,143,.22)" : "rgba(185,211,184,.22)";
  const dark = red ? "rgba(79,15,32,.25)" : "rgba(17,53,46,.25)";
  for (let i = 0; i < 10500; i++) {
    const x = random() * size;
    const y = random() * size;
    const angle = random() * turn;
    const length = 1 + random() * 3.6;
    const vx = Math.cos(angle) * length;
    const vy = Math.sin(angle) * length;
    context.strokeStyle = i % 3 === 0 ? light : dark;
    context.lineWidth = 0.35 + 0.36 * random();
    wrappedMark(context, x, y, 6, (ctx, px, py) => {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + vx, py + vy);
      ctx.stroke();
    });
  }
}

// Jittered Voronoi sites on a torus. Color, edge distance and local position
// let leather read as grain while granite reads as differently colored crystals.
function cellField(count, random) {
  const total = count * count;
  const offsetX = Float32Array.from(
    { length: total },
    () => 0.1 + 0.8 * random(),
  );
  const offsetY = Float32Array.from(
    { length: total },
    () => 0.1 + 0.8 * random(),
  );
  const character = Float32Array.from({ length: total }, () => random());
  return (x, y, out) => {
    const gx = (x * count) / size;
    const gy = (y * count) / size;
    const col = Math.floor(gx);
    const row = Math.floor(gy);
    let first = Infinity;
    let second = Infinity;
    let closest = 0;
    let localX = 0;
    let localY = 0;
    for (let sy = row - 1; sy <= row + 1; sy++) {
      const wrappedRow = wrap(sy, count) * count;
      for (let sx = col - 1; sx <= col + 1; sx++) {
        const index = wrappedRow + wrap(sx, count);
        const dx = gx - sx - offsetX[index];
        const dy = gy - sy - offsetY[index];
        const square = dx * dx + dy * dy;
        if (square < first) {
          second = first;
          first = square;
          closest = index;
          localX = dx;
          localY = dy;
        } else if (square < second) {
          second = square;
        }
      }
    }
    out.edge = Math.sqrt(second) - Math.sqrt(first);
    out.character = character[closest];
    out.x = localX;
    out.y = localY;
  };
}

function leather(context, random, neutral = false) {
  const pebbles = cellField(66, random);
  const crease = noiseField(25, 28, random);
  const warp = noiseField(17, 22, random);
  const coarse = noiseField(6, 5, random);
  const cell = {};
  raster(context, (x, y, rgb) => {
    pebbles(x + 3.5 * warp(x, y), y + 2.8 * crease(x, y), cell);
    const groove = Math.max(0, 1 - cell.edge * 8);
    const rim = Math.max(0, 1 - Math.abs(cell.edge - 0.18) * 8);
    const highlight = Math.max(0, -cell.x - cell.y);
    const shade =
      6.5 * coarse(x, y) +
      4.5 * crease(x, y) +
      7 * (cell.character - 0.5) -
      16 * groove +
      (3 + 12 * highlight) * rim +
      (random() - 0.5) * 7;
    if (neutral) tone(rgb, 181, 174, 168, shade, 1, 0.95);
    else tone(rgb, 171, 107, 66, shade, 1.08, 0.77);
  });
}

function granite(context, random) {
  const crystals = cellField(118, random);
  const veins = noiseField(21, 27, random);
  const flecks = noiseField(169, 191, random);
  const quartz = noiseField(70, 92, random);
  const cell = {};
  raster(context, (x, y, rgb) => {
    const vein = veins(x, y);
    crystals(x + 1.8 * vein, y + 1.4 * quartz(x, y), cell);
    const mineral = cell.character;
    const facet =
      mineral < 0.11
        ? -48
        : mineral < 0.32
          ? -23
          : mineral < 0.57
            ? 0
            : mineral < 0.9
              ? 20
              : 38;
    const shade =
      12 * vein +
      15 * quartz(x, y) +
      21 * flecks(x, y) +
      facet +
      (random() - 0.5) * 15;
    tone(rgb, 146 + (mineral > 0.74 ? 6 : 0), 148, 148, shade, 1, 0.95);
  });
}

const recipes = {
  "table-oak": { seed: 0x4c9971, paint: oakTable },
  wood: { seed: 0x4195bb3, paint: walnut },
  neoprene: { seed: 0x2a50539, paint: neoprene },
  felt: { seed: 0x42a50b9, paint: felt },
  leather: { seed: 0xef130a4b, paint: leather },
  granite: { seed: 0xa134eca2, paint: granite },
  "yacht-felt": { seed: 0x985ce3, paint: (ctx, rng) => felt(ctx, rng, true) },
  "cup-hide": {
    seed: 0xef130a4b,
    paint: (ctx, rng) => leather(ctx, rng, true),
  },
};

/** Shared CanvasTexture or swatch source; callers should treat it as read-only. */
export function textureTile(key) {
  if (tileCache.has(key)) return tileCache.get(key);
  const recipe = recipes[key];
  if (!recipe) throw new RangeError("Unknown surface: " + key);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { alpha: false });
  recipe.paint(context, randomStream(recipe.seed));
  tileCache.set(key, canvas);
  return canvas;
}

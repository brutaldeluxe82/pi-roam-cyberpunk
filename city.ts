// The living city behind Pi Roam: a low-resolution pixel-art Blade Runner skyline rendered to one canvas and scaled up
// with nearest-neighbour sampling. It is a pure browser module (no React): `createCity(canvas)` builds the scene, gives
// it the sessions that are working or failed, and runs the animation loop — walkers, spinners, rain, neon flicker and
// occasional events (a passing blimp, a police sweep, an origami unicorn, a rocket launch…).

import { drawText, drawTextCentered, textWidth } from "./font.ts";

export type CityActivity = {
	readonly working: readonly string[];
	readonly failed: readonly string[];
};

export type CityHandle = {
	setActivity(activity: CityActivity): void;
	destroy(): void;
};

type Rgb = readonly [number, number, number];

function rgbOf(hex: string): Rgb {
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function cssOf(c: Rgb): string {
	return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function hash01(n: number): number {
	const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return x - Math.floor(x);
}

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
	ctx.fillStyle = color;
	ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function clamp(v: number, lo: number, hi: number): number {
	return v < lo ? lo : v > hi ? hi : v;
}

/** Ordered dither threshold (4×4 Bayer matrix), for pixel-art gradients. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function bayer(x: number, y: number): number {
	return ((BAYER[(y & 3) * 4 + (x & 3)] ?? 8) + 0.5) / 16;
}

function makeLayer(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");
	if (ctx === null) throw new Error("2d canvas refused");
	ctx.imageSmoothingEnabled = false;
	return { canvas, ctx };
}

const SKY = [
	"#02030a",
	"#040511",
	"#060818",
	"#080a20",
	"#0b0b28",
	"#100c2e",
	"#160d33",
	"#1e0f37",
	"#28123a",
	"#33153c",
	"#3f183e",
	"#4b1c40",
].map(rgbOf);

const WINDOW_COLORS = ["#d9a441", "#c98a1c", "#c7b187", "#2cc0d8", "#1e9fb8", "#d151b8", "#a586d6", "#79c4d8"];
const COAT_COLORS = ["#1b2742", "#2b1b36", "#172f2e", "#33202c", "#212b3d", "#241c46"];
const SKIN_COLORS = ["#d9a47a", "#b77f5c", "#8c5e44", "#f1c9a0", "#6e4a36"];
const UMBRELLAS = ["#ff2bd6", "#22f0ff", "#ffb000", "#3dff9e", "#ff5c7a", "#b48cff"];
const CAR_ACCENTS = ["#22f0ff", "#ff2bd6", "#ffb000", "#3dff9e", "#b48cff", "#ff5c7a"];
const NEON = {
	cyan: "#22f0ff",
	magenta: "#ff2bd6",
	amber: "#ffb000",
	green: "#3dff9e",
	red: "#ff3355",
	white: "#e8fbff",
};

type Sign = {
	x: number;
	y: number;
	w: number;
	h: number;
	color: string;
	seed: number;
	canvas: HTMLCanvasElement;
};

type DynWindow = { x: number; y: number; color: string; dark: string; seed: number };
type Beacon = { x: number; y: number; seed: number };
type Lamp = { x: number; y: number };
type Vent = { x: number; y: number; seed: number };

type Scene = {
	W: number;
	H: number;
	streetY: number;
	sky: HTMLCanvasElement;
	far: HTMLCanvasElement;
	mid: HTMLCanvasElement;
	ground: HTMLCanvasElement;
	signs: Sign[];
	windows: DynWindow[];
	beacons: Beacon[];
	lamps: Lamp[];
	vents: Vent[];
	billboard: { x: number; y: number; w: number; h: number };
	stall: { x: number; y: number };
};

function buildSky(W: number, H: number, streetY: number, rng: () => number): HTMLCanvasElement {
	const { canvas, ctx } = makeLayer(W, H);
	// Dithered night gradient, town-lit near the horizon.
	for (let y = 0; y < streetY + 4; y++) {
		const t = clamp(y / (streetY * 0.92), 0, 1);
		const f = t * (SKY.length - 1);
		const lo = Math.floor(f);
		const frac = f - lo;
		const a = SKY[lo] ?? SKY[0]!;
		const b = SKY[Math.min(SKY.length - 1, lo + 1)] ?? a;
		for (let x = 0; x < W; x++) {
			const pick = frac > bayer(x, y) ? b : a;
			ctx.fillStyle = cssOf(pick);
			ctx.fillRect(x, y, 1, 1);
		}
	}
	// Stars: sparse and faint, fading out toward the smoggy horizon.
	for (let i = 0; i < Math.round((W * H) / 900); i++) {
		const x = Math.floor(rng() * W);
		const y = Math.floor(rng() * H * 0.45);
		if (rng() > 0.65 - (y / (H * 0.45)) * 0.5) continue;
		ctx.fillStyle = rng() > 0.8 ? "#cfe6ff" : rng() > 0.5 ? "#7ba7d6" : "#4b6b9c";
		ctx.fillRect(x, y, 1, 1);
	}
	// A huge smoggy moon hanging over the spires.
	const mcx = Math.round(W * 0.8);
	const mcy = Math.round(H * 0.16);
	const mr = Math.max(6, Math.round(H * 0.055));
	const moonA = rgbOf("#c9a37a");
	const moonB = rgbOf("#8f7ba8");
	for (let dy = -mr; dy <= mr; dy++) {
		const half = Math.round(Math.sqrt(Math.max(0, mr * mr - dy * dy)));
		for (let dx = -half; dx <= half; dx++) {
			const edge = Math.sqrt(dx * dx + dy * dy) / mr;
			const col = edge > 0.86 && bayer(mcx + dx, mcy + dy) > 0.45 ? moonB : moonA;
			ctx.fillStyle = cssOf(col);
			ctx.fillRect(mcx + dx, mcy + dy, 1, 1);
		}
	}
	// Smog bands crossing the moon and the horizon glow.
	ctx.save();
	ctx.globalAlpha = 0.55;
	ctx.fillStyle = "#1a1035";
	for (let i = 0; i < 5; i++) {
		const by = mcy - mr + Math.round(rng() * mr * 2);
		ctx.fillRect(mcx - mr - 4 + Math.round(rng() * 6), by, mr * 2 + 6, 1 + (rng() > 0.6 ? 1 : 0));
	}
	ctx.restore();
	const glow = rgbOf("#ff7a3d");
	for (let y = streetY - 36; y < streetY + 4; y++) {
		const a = clamp(1 - (streetY - y) / 36, 0, 1) * 0.16;
		if (a <= 0) continue;
		ctx.fillStyle = `rgba(${glow[0]},${glow[1]},${glow[2]},${a.toFixed(3)})`;
		ctx.fillRect(0, y, W, 1);
	}
	return canvas;
}

function buildFar(
	W: number,
	H: number,
	streetY: number,
	rng: () => number,
): {
	canvas: HTMLCanvasElement;
	beacons: Beacon[];
} {
	const { canvas, ctx } = makeLayer(W, H);
	const base = streetY - 2;
	const colors = ["#1b1c46", "#17193f", "#14173a", "#201d4c"];
	let x = -6;
	while (x < W + 6) {
		const w = 7 + Math.floor(rng() * 13);
		const h = Math.round(H * (0.09 + rng() * 0.24));
		const top = base - h;
		ctx.fillStyle = colors[Math.floor(rng() * colors.length)] ?? colors[0]!;
		ctx.fillRect(x, top, w, h + 2);
		if (rng() > 0.55) {
			const tw = Math.max(3, Math.round(w * 0.6));
			ctx.fillRect(x + Math.round((w - tw) / 2), top - 3, tw, 3);
		}
		if (rng() > 0.6) {
			const ax = x + 2 + Math.floor(rng() * Math.max(1, w - 4));
			const ah = 3 + Math.floor(rng() * 7);
			ctx.fillRect(ax, top - ah, 1, ah);
		}
		for (let wy = top + 3; wy < base - 2; wy += 3) {
			for (let wx = x + 1; wx < x + w - 1; wx += 3) {
				if (rng() < 0.05) {
					ctx.fillStyle = rng() > 0.5 ? "#d69a4d" : "#4aa8c4";
					ctx.fillRect(wx, wy, 1, 1);
				}
			}
		}
		x += w + Math.floor(rng() * 3) - 1;
	}
	// The stepped arcology pyramid: Tyrell's ziggurat on the skyline.
	const pw = Math.round(W * 0.14);
	const ph = Math.round(H * 0.27);
	const pxc = Math.round(W * 0.16);
	const tiers = 6;
	for (let i = 0; i < tiers; i++) {
		const tw = Math.round(pw * (1 - i / tiers));
		const th = Math.round(ph / tiers);
		const ty = base - (i + 1) * th;
		ctx.fillStyle = "#262354";
		ctx.fillRect(pxc - Math.round(tw / 2), ty, tw, th + 1);
		ctx.fillStyle = "#3b3a86";
		ctx.fillRect(pxc - Math.round(tw / 2), ty, tw, 1);
		// Two rows of tiny lit windows on each tier.
		for (let wx = pxc - Math.round(tw / 2) + 2; wx < pxc + Math.round(tw / 2) - 2; wx += 3) {
			if (rng() < 0.5) {
				ctx.fillStyle = "#ffc14d";
				ctx.fillRect(wx, ty + Math.round(th / 2), 1, 1);
			}
		}
	}
	const beacon = { x: pxc, y: base - ph - 2, seed: 11 };
	ctx.fillStyle = "#4a4890";
	ctx.fillRect(beacon.x, beacon.y, 1, 3);
	// A distant broadcast needle.
	const nx = Math.round(W * 0.88);
	const nh = Math.round(H * 0.3);
	ctx.fillStyle = "#191a40";
	ctx.fillRect(nx, base - nh, 2, nh);
	ctx.fillRect(nx - 2, base - nh + 8, 6, 1);
	const beacon2 = { x: nx, y: base - nh - 1, seed: 47 };
	return { canvas, beacons: [beacon, beacon2] };
}

function buildMid(
	W: number,
	H: number,
	streetY: number,
	rng: () => number,
	billboard: { x: number; y: number; w: number; h: number },
): {
	canvas: HTMLCanvasElement;
	windows: DynWindow[];
	beacons: Beacon[];
} {
	const { canvas, ctx } = makeLayer(W, H);
	const base = streetY + 4;
	const windows: DynWindow[] = [];
	const beacons: Beacon[] = [];
	const bodyColors = ["#0d1228", "#0b0f22", "#11162f", "#0d1528", "#101a31", "#0e132c"];
	let x = -4;
	while (x < W + 4) {
		const w = 15 + Math.floor(rng() * 22);
		const h = Math.round(H * (0.2 + rng() * 0.28));
		const top = base - h;
		const body = bodyColors[Math.floor(rng() * bodyColors.length)] ?? bodyColors[0]!;
		ctx.fillStyle = body;
		ctx.fillRect(x, top, w, h + 2);
		// Roof furniture: step, water tank, antenna, pipes.
		const roof = rng();
		if (roof > 0.62) {
			const tw = Math.max(4, Math.round(w * 0.5));
			ctx.fillStyle = body;
			ctx.fillRect(x + Math.round((w - tw) / 2), top - 3, tw, 3);
			if (rng() > 0.5) {
				const ax = x + Math.round(w / 2);
				const ah = 4 + Math.floor(rng() * 8);
				ctx.fillRect(ax, top - 3 - ah, 1, ah);
				if (rng() > 0.4) beacons.push({ x: ax, y: top - 3 - ah - 1, seed: rng() * 100 });
			}
		} else if (roof > 0.34) {
			const tx = x + 2 + Math.floor(rng() * Math.max(1, w - 8));
			ctx.fillRect(tx, top - 4, 4, 4);
			ctx.fillRect(tx + 1, top - 5, 2, 1);
		}
		// A neon edge strip on some towers.
		if (rng() > 0.66) {
			const edge = x + (rng() > 0.5 ? 0 : w - 1);
			const colors = ["#1f4a6e", "#5a2358", "#1f5a4a", "#5c4a1f"];
			ctx.fillStyle = colors[Math.floor(rng() * colors.length)] ?? colors[0]!;
			ctx.fillRect(edge, top + 2, 1, h - 4);
		}
		// Windows: mostly lit grids, some kept dynamic to flicker.
		for (let wy = top + 3; wy < base - 3; wy += 3) {
			for (let wx = x + 2; wx < x + w - 2; wx += 3) {
				if (rng() > 0.2) continue;
				const color = WINDOW_COLORS[Math.floor(rng() * WINDOW_COLORS.length)] ?? "#c98a1c";
				if (windows.length < 18 && rng() < 0.1) {
					windows.push({ x: wx, y: wy, color, dark: body, seed: windows.length * 7.3 + rng() * 5 });
				} else {
					ctx.fillStyle = color;
					ctx.fillRect(wx, wy, 1, rng() > 0.8 ? 2 : 1);
				}
			}
		}
		x += w + 1 + Math.floor(rng() * 4);
	}
	// The billboard's host tower: a steel-and-glass slab rising behind the board, so the screen is mounted, not floating.
	const towerX = Math.max(-2, billboard.x - 10);
	const towerW = Math.min(W + 4 - towerX, billboard.w + 20);
	const crownY = billboard.y - 5;
	px(ctx, towerX + 2, crownY, towerW - 4, base - crownY + 2, "#0c142c");
	// Shoulders beside the board, with lit vertical edges.
	px(ctx, towerX, billboard.y + 2, 3, base - billboard.y - 2, "#0a1024");
	px(ctx, towerX, billboard.y + 2, 1, base - billboard.y - 2, "#1b2b52");
	px(ctx, towerX + towerW - 3, billboard.y + 2, 3, base - billboard.y - 2, "#0a1024");
	px(ctx, towerX + towerW - 1, billboard.y + 2, 1, base - billboard.y - 2, "#1b2b52");
	// Roof crown above the board: parapet, service boxes, antenna mast and its beacon.
	px(ctx, towerX + 2, crownY, towerW - 4, 1, "#243766");
	px(ctx, towerX + 5, crownY - 2, towerW - 10, 1, "#162446");
	px(ctx, towerX + 8, crownY - 2, 1, 2, "#162446");
	px(ctx, towerX + towerW - 9, crownY - 2, 1, 2, "#162446");
	const mastX = Math.round(billboard.x + billboard.w / 2);
	const mastH = Math.max(8, Math.round(H * 0.035));
	px(ctx, mastX, crownY - 2 - mastH, 1, mastH, "#1c2c54");
	px(ctx, mastX - 2, crownY - 2 - mastH + 3, 5, 1, "#1c2c54");
	px(ctx, mastX - 4, crownY - 2 - mastH + 6, 9, 1, "#162446");
	beacons.push({ x: mastX, y: crownY - 3 - mastH, seed: 73 });
	const roofBox = Math.min(10, Math.round(towerW * 0.2));
	px(ctx, towerX + 6, crownY - 4, roofBox, 4, "#101a36");
	px(ctx, towerX + 6, crownY - 4, roofBox, 1, "#1e3058");
	px(ctx, towerX + towerW - 6 - roofBox, crownY - 3, roofBox, 3, "#101a36");
	px(ctx, towerX + towerW - 6 - roofBox, crownY - 3, roofBox, 1, "#1e3058");
	// Floor ledges and windows down the shaft below the board.
	for (let ly = billboard.y + billboard.h + 12; ly < base - 2; ly += 9) {
		px(ctx, towerX + 2, ly, towerW - 4, 1, "#132040");
	}
	for (let wy = billboard.y + billboard.h + 15; wy < base - 3; wy += 3) {
		for (let wx = towerX + 5; wx < towerX + towerW - 4; wx += 3) {
			if (rng() < 0.28) {
				ctx.fillStyle = WINDOW_COLORS[Math.floor(rng() * WINDOW_COLORS.length)] ?? "#c98a1c";
				ctx.fillRect(wx, wy, 1, 1);
			}
		}
	}
	// The screen's heavy steel bezel, bolted to the tower face.
	px(ctx, billboard.x - 4, billboard.y - 4, billboard.w + 8, billboard.h + 8, "#050813");
	px(ctx, billboard.x - 5, billboard.y - 1, billboard.w + 10, 1, "#22345c");
	px(ctx, billboard.x - 5, billboard.y + billboard.h, billboard.w + 10, 1, "#22345c");
	px(ctx, billboard.x - 5, billboard.y - 1, 1, billboard.h + 2, "#22345c");
	px(ctx, billboard.x + billboard.w + 4, billboard.y - 1, 1, billboard.h + 2, "#22345c");
	for (const bx of [billboard.x - 3, billboard.x + billboard.w + 1]) {
		for (const by of [billboard.y - 3, billboard.y + billboard.h + 1]) px(ctx, bx, by, 2, 2, "#34497a");
	}
	// Maintenance catwalk under the screen, with railing and diagonal braces down to the shaft.
	const walkY = billboard.y + billboard.h + 7;
	px(ctx, billboard.x - 7, walkY, billboard.w + 14, 1, "#1a2a4e");
	for (let bx = billboard.x - 5; bx < billboard.x + billboard.w + 5; bx += 7) px(ctx, bx, walkY - 3, 1, 3, "#162446");
	px(ctx, billboard.x - 7, walkY - 4, billboard.w + 14, 1, "#162446");
	for (let i = 0; i < 6; i++) {
		px(ctx, billboard.x - 7 + i * 2, walkY + 1 + i, 2, 1, "#101a36");
		px(ctx, billboard.x + billboard.w + 5 - i * 2, walkY + 1 + i, 2, 1, "#101a36");
	}
	return { canvas, windows, beacons };
}

type SignDef = {
	text: string;
	color: string;
	/** Centre x as a fraction of W. */
	fx: number;
	/** Top y as a fraction of H. */
	fy: number;
	vertical?: boolean;
};

function buildSign(def: SignDef, W: number, H: number, streetY: number, seed: number): Sign {
	const horizontal = def.vertical !== true;
	const w = horizontal ? textWidth(def.text, 1, 1) + 6 : 9;
	const h = horizontal ? 9 : def.text.length * 6 + 4;
	const { canvas, ctx } = makeLayer(w, h);
	px(ctx, 0, 0, w, h, "#050817");
	ctx.globalAlpha = 0.7;
	ctx.fillStyle = def.color;
	ctx.fillRect(0, 0, w, 1);
	ctx.fillRect(0, h - 1, w, 1);
	ctx.fillRect(0, 0, 1, h);
	ctx.fillRect(w - 1, 0, 1, h);
	ctx.globalAlpha = 1;
	if (horizontal) {
		drawText(ctx, def.text, 3, 2, def.color, 1, 1);
	} else {
		for (let i = 0; i < def.text.length; i++) {
			const ch = def.text[i] ?? " ";
			drawText(ctx, ch, 2, 2 + i * 6, def.color, 1, 1);
		}
	}
	let x = Math.round(W * def.fx - w / 2);
	let y = Math.round(H * def.fy);
	x = clamp(x, 2, Math.max(2, W - w - 2));
	y = clamp(y, 6, Math.max(6, streetY - h - 4));
	return { x, y, w, h, color: def.color, seed, canvas };
}

const SIGN_DEFS: readonly SignDef[] = [
	{ text: "HOTEL", color: "#ff2bd6", fx: 0.05, fy: 0.36, vertical: true },
	{ text: "BAR", color: "#22f0ff", fx: 0.175, fy: 0.5, vertical: true },
	{ text: "NOODLES", color: "#ffb000", fx: 0.36, fy: 0.28, vertical: true },
	{ text: "TYRELL", color: "#22f0ff", fx: 0.9, fy: 0.3, vertical: true },
	{ text: "NEXUS", color: "#ff2bd6", fx: 0.975, fy: 0.46, vertical: true },
	{ text: "OFF-WORLD", color: "#3dff9e", fx: 0.24, fy: 0.57 },
];

function buildGround(
	W: number,
	H: number,
	streetY: number,
	rng: () => number,
): {
	canvas: HTMLCanvasElement;
	lamps: Lamp[];
	vents: Vent[];
	stall: { x: number; y: number };
} {
	const { canvas, ctx } = makeLayer(W, H);
	const groundColors = ["#0a0d1e", "#090b19", "#080a15", "#060811", "#05070e"].map(rgbOf);
	for (let y = streetY; y < H; y++) {
		const t = (y - streetY) / Math.max(1, H - streetY);
		const f = t * (groundColors.length - 1);
		const lo = Math.floor(f);
		const frac = f - lo;
		const a = groundColors[lo] ?? groundColors[0]!;
		const b = groundColors[Math.min(groundColors.length - 1, lo + 1)] ?? a;
		for (let x = 0; x < W; x++) {
			ctx.fillStyle = cssOf(frac > bayer(x, y) ? b : a);
			ctx.fillRect(x, y, 1, 1);
		}
	}
	// Curb and the first wet slab.
	px(ctx, 0, streetY, W, 1, "#1c2648");
	px(ctx, 0, streetY + 1, W, 1, "#131a34");
	for (let i = 0; i < Math.round(W / 14); i++) {
		const sx = Math.floor(rng() * W);
		px(ctx, sx, streetY, 2 + Math.floor(rng() * 3), 1, rng() > 0.5 ? "#2b5d7a" : "#5a2b5d");
	}
	// Pavement seams for a sense of depth.
	for (let y = streetY + 6; y < H; y += 7) {
		px(ctx, 0, y, W, 1, "rgba(0,0,0,0.35)");
		for (let x = Math.floor(rng() * 14); x < W; x += 18 + Math.floor(rng() * 22)) {
			px(ctx, x, y - 6, 1, 6, "rgba(0,0,0,0.25)");
		}
	}
	// Puddles: dark mirrors with a rim glint.
	for (let i = 0; i < Math.round(W / 55); i++) {
		const pxx = Math.floor(rng() * W);
		const pyy = streetY + 8 + Math.floor(rng() * (H - streetY - 12));
		const pw = 8 + Math.floor(rng() * 18);
		px(ctx, pxx, pyy, pw, 2, "#04060f");
		px(ctx, pxx + 1, pyy + 2, pw - 2, 1, "#04060f");
		px(ctx, pxx + 2, pyy, 2, 1, "#24506a");
	}
	// Street lamps.
	const lamps: Lamp[] = [];
	const lampXs = [0.07, 0.32, 0.66, 0.93];
	for (const fx of lampXs) {
		const lx = Math.round(W * fx);
		const poleH = Math.round(H * 0.11);
		px(ctx, lx, streetY - poleH, 1, poleH + 6, "#0c1022");
		px(ctx, lx, streetY - poleH, 4, 1, "#0c1022");
		px(ctx, lx + 3, streetY - poleH + 1, 2, 1, "#ffd27a");
		px(ctx, lx + 1, streetY + 4, 1, 8, "rgba(255,210,122,0.08)");
		lamps.push({ x: lx + 4, y: streetY - poleH + 1 });
	}
	// Vent grates (steam is drawn live).
	const vents: Vent[] = [
		{ x: Math.round(W * 0.26), y: streetY + 9, seed: 3.1 },
		{ x: Math.round(W * 0.6), y: streetY + 13, seed: 8.4 },
	];
	for (const v of vents) {
		px(ctx, v.x - 2, v.y, 5, 2, "#0a0e1c");
		px(ctx, v.x - 1, v.y, 1, 1, "#1d2a44");
		px(ctx, v.x + 1, v.y, 1, 1, "#1d2a44");
	}
	// The noodle stall: a warm pocket in the cold street.
	const stall = { x: Math.round(W * 0.1), y: streetY + 17 };
	px(ctx, stall.x, stall.y, 26, 8, "#151a2e");
	px(ctx, stall.x, stall.y, 26, 1, "#2a3358");
	px(ctx, stall.x + 2, stall.y + 2, 22, 2, "#ffb000");
	for (let i = 0; i < 22; i += 4) px(ctx, stall.x + 2 + i, stall.y + 2, 2, 2, "#ff2bd6");
	px(ctx, stall.x + 1, stall.y + 5, 24, 1, "#ffd27a");
	px(ctx, stall.x + 4, stall.y + 6, 2, 2, "#0a0d1c");
	px(ctx, stall.x + 20, stall.y + 6, 2, 2, "#0a0d1c");
	px(ctx, stall.x + 9, stall.y - 2, 8, 1, "#3a2a20");
	px(ctx, stall.x + 10, stall.y - 1, 6, 1, "#ffcf7a");
	// A parked spinner silhouette at the kerb.
	const sp = Math.round(W * 0.74);
	px(ctx, sp, streetY + 15, 14, 2, "#141c34");
	px(ctx, sp + 3, streetY + 14, 6, 1, "#233256");
	px(ctx, sp + 1, streetY + 17, 2, 1, "#3a4568");
	px(ctx, sp + 11, streetY + 17, 2, 1, "#3a4568");
	px(ctx, sp + 13, streetY + 15, 1, 1, "#ff3355");
	// Trash bins and a hydrant.
	px(ctx, Math.round(W * 0.48), streetY + 12, 4, 5, "#111830");
	px(ctx, Math.round(W * 0.48), streetY + 12, 4, 1, "#22305a");
	px(ctx, Math.round(W * 0.9), streetY + 9, 2, 4, "#512224");
	px(ctx, Math.round(W * 0.9) - 1, streetY + 10, 4, 1, "#7a2e32");
	return { canvas, lamps, vents, stall };
}

function buildScene(W: number, H: number): Scene {
	const rng = mulberry32(0x5eed1a);
	const streetY = Math.round(H * 0.8);
	const billboardW = clamp(Math.round(W * 0.27), 56, 120);
	const billboardH = clamp(Math.round(billboardW * 0.42), 25, 52);
	const billboard = {
		x: Math.round((W - billboardW) * 0.7),
		y: Math.round(H * 0.115),
		w: billboardW,
		h: billboardH,
	};
	const sky = buildSky(W, H, streetY, rng);
	const far = buildFar(W, H, streetY, rng);
	const mid = buildMid(W, H, streetY, rng, billboard);
	const ground = buildGround(W, H, streetY, rng);
	const signs = SIGN_DEFS.map((def, i) => buildSign(def, W, H, streetY, i * 13.7 + 2.3));
	return {
		W,
		H,
		streetY,
		sky,
		far: far.canvas,
		mid: mid.canvas,
		ground: ground.canvas,
		signs,
		windows: mid.windows,
		beacons: [...far.beacons, ...mid.beacons],
		lamps: ground.lamps,
		vents: ground.vents,
		billboard,
		stall: ground.stall,
	};
}

type Walker = {
	x: number;
	y: number;
	dir: 1 | -1;
	speed: number;
	phase: number;
	coat: string;
	skin: string;
	umbrella: string | null;
	accent: string;
	agent: boolean;
	seed: number;
};

type Spinner = {
	x: number;
	y: number;
	baseY: number;
	vx: number;
	bobAmp: number;
	bobPhase: number;
	size: 1 | 2;
	accent: string;
};

type Drop = { x: number; y: number; speed: number; len: number; bright: boolean };

type EventKind =
	| "blimp"
	| "police"
	| "tears"
	| "unicorn"
	| "traffic"
	| "drones"
	| "rocket"
	| "lightning"
	| "noodle"
	| "complete";

type ActiveEvent = { kind: EventKind; start: number; dur: number; label?: string; seed: number };

const EVENT_DURATION: Record<EventKind, number> = {
	blimp: 24,
	police: 9,
	tears: 15,
	unicorn: 16,
	traffic: 12,
	drones: 12,
	rocket: 7,
	lightning: 1.3,
	noodle: 10,
	complete: 7,
};

const CLOUDS = [
	{ x: 0.08, y: 0.1, w: 0.3, h: 2, color: "#120b2c", speed: 1.4 },
	{ x: 0.55, y: 0.22, w: 0.26, h: 3, color: "#1a1038", speed: 0.9 },
	{ x: 0.3, y: 0.33, w: 0.4, h: 2, color: "#0e0a24", speed: 1.8 },
	{ x: 0.75, y: 0.06, w: 0.2, h: 2, color: "#1c123c", speed: 1.1 },
];

const UNICORN = ["..W..W..", ".WW.WWW.", "..WWWWW.", "...WWW.W", "...WWW..", "....W..."];
const DRONE_FORMATION = [
	[0, 0],
	[-8, 5],
	[8, 5],
	[-16, 10],
	[16, 10],
	[0, 12],
	[-8, 18],
	[8, 18],
];

export function createCity(canvas: HTMLCanvasElement): CityHandle {
	const context = canvas.getContext("2d");
	if (context === null) return { setActivity() {}, destroy() {} };
	const ctx: CanvasRenderingContext2D = context;
	ctx.imageSmoothingEnabled = false;

	let W = 0;
	let H = 0;
	let scene: Scene | null = null;
	let destroyed = false;
	let reduced = false;
	try {
		reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	} catch {
		reduced = false;
	}

	let time = 0;
	let raf = 0;
	let last = 0;
	let acc = 0;
	const STEP_MS = 1000 / 15;

	let activity: CityActivity = { working: [], failed: [] };
	let walkers: Walker[] = [];
	let spinners: Spinner[] = [];
	let drops: Drop[] = [];
	let activeEvent: ActiveEvent | null = null;
	let pendingEvents: { kind: EventKind; label?: string }[] = [];
	let nextEventAt = 8;
	let lastEventKind: EventKind | null = null;
	let nextCarAt = 0;
	let nextWalkerAt = 0;
	let lightningSeed = 1;

	const rng = mulberry32(0xc0ffee);

	function resetEntities(): void {
		if (scene === null) return;
		walkers = [];
		spinners = [];
		drops = [];
		activeEvent = null;
		pendingEvents = [];
		nextEventAt = time + (activity.working.length > 0 ? 6 + rng() * 6 : 18 + rng() * 12);
		nextCarAt = time;
		nextWalkerAt = time;
		// Start with a lived-in street even before the first tick of the loop.
		const initialWalkers = clamp(4 + activity.working.length * 2, 4, 14);
		for (let i = 0; i < initialWalkers; i++) {
			const w = makeWalker(true);
			w.x = Math.round(rng() * W);
			w.agent = i < activity.working.length;
			walkers.push(w);
		}
		const initialCars = clamp(1 + activity.working.length, 1, 6);
		for (let i = 0; i < initialCars; i++) {
			const s = makeSpinner();
			s.x = Math.round(rng() * W);
			spinners.push(s);
		}
		const dropCount = rainCount();
		for (let i = 0; i < dropCount; i++) drops.push(makeDrop(true));
	}

	function makeDrop(scattered: boolean): Drop {
		return {
			x: rng() * (W + 40),
			y: scattered ? rng() * H : -4 - rng() * 20,
			speed: 85 + rng() * 95,
			len: 3 + Math.floor(rng() * 3),
			bright: rng() > 0.55,
		};
	}

	function rainCount(): number {
		const base = Math.round((W * H) / 1800);
		let factor = 1 + Math.min(1, activity.working.length * 0.12);
		if (activeEvent?.kind === "tears") factor *= 2.1;
		if (activeEvent?.kind === "police") factor *= 1.3;
		return clamp(Math.round(base * factor), 24, 340);
	}

	function makeWalker(scattered: boolean): Walker {
		const dir: 1 | -1 = rng() > 0.5 ? 1 : -1;
		const yMin = (scene?.streetY ?? H * 0.8) + 5;
		const y = Math.round(yMin + rng() * Math.max(2, H - yMin - 3));
		const depth = clamp((y - yMin) / Math.max(1, H - yMin), 0, 1);
		const umb = rng();
		return {
			x: scattered ? rng() * W : dir > 0 ? -10 : W + 10,
			y,
			dir,
			speed: 4.5 + rng() * 3.5 + depth * 2.5,
			phase: rng() * 4,
			coat: COAT_COLORS[Math.floor(rng() * COAT_COLORS.length)] ?? "#1b2742",
			skin: SKIN_COLORS[Math.floor(rng() * SKIN_COLORS.length)] ?? "#d9a47a",
			umbrella: umb < 0.5 ? null : (UMBRELLAS[Math.floor(rng() * UMBRELLAS.length)] ?? "#22f0ff"),
			accent: rng() > 0.5 ? NEON.cyan : NEON.magenta,
			agent: false,
			seed: rng() * 100,
		};
	}

	function makeSpinner(): Spinner {
		if (scene === null) throw new Error("no scene");
		const dir = rng() > 0.5 ? 1 : -1;
		const lane = rng();
		const baseY = Math.round(H * (0.14 + lane * 0.44));
		const size: 1 | 2 = baseY > H * 0.4 && rng() > 0.35 ? 2 : 1;
		const speed = (size === 2 ? 34 : 22) + rng() * 26 + Math.min(18, activity.working.length * 3);
		const startX = dir > 0 ? -18 - rng() * 30 : W + 18 + rng() * 30;
		return {
			x: startX,
			y: baseY,
			baseY,
			vx: dir * speed,
			bobAmp: 1 + rng() * 1.6,
			bobPhase: rng() * 6,
			size,
			accent: CAR_ACCENTS[Math.floor(rng() * CAR_ACCENTS.length)] ?? CAR_ACCENTS[0]!,
		};
	}

	function startEvent(kind: EventKind, label?: string): void {
		const ev: ActiveEvent = { kind, start: time, dur: EVENT_DURATION[kind], label, seed: rng() * 1000 };
		activeEvent = ev;
		lastEventKind = kind;
		if (kind === "traffic") spawnJam();
		if (kind === "lightning") lightningSeed = 1 + Math.floor(rng() * 97);
	}

	function forceEvent(kind: EventKind, label?: string): void {
		if (activeEvent === null) {
			startEvent(kind, label);
		} else if (pendingEvents.length < 3) {
			pendingEvents.push({ kind, label });
		}
	}

	function spawnJam(): void {
		const dir = rng() > 0.5 ? 1 : -1;
		const laneY = Math.round(H * (0.3 + rng() * 0.16));
		for (let i = 0; i < 7; i++) {
			spinners.push({
				x: dir > 0 ? -16 - i * 22 : W + 16 + i * 22,
				y: laneY,
				baseY: laneY,
				vx: dir * (18 + rng() * 6),
				bobAmp: 0.8,
				bobPhase: rng() * 6,
				size: 2,
				accent: i % 2 === 0 ? NEON.amber : NEON.red,
			});
		}
	}

	function pickRandomEvent(): { kind: EventKind; label?: string } {
		const working = activity.working.length;
		const failed = activity.failed;
		const pool: EventKind[] =
			working > 0
				? ["blimp", "traffic", "drones", "unicorn", "tears", "rocket", "noodle", "police", "lightning"]
				: ["blimp", "unicorn", "tears", "noodle", "drones", "lightning", "rocket"];
		const weighted: EventKind[] = [];
		for (const k of pool) {
			if (k === lastEventKind) continue;
			weighted.push(k);
			if (k === "blimp" || k === "unicorn" || k === "noodle") weighted.push(k);
			if (working > 1 && (k === "traffic" || k === "drones" || k === "rocket")) weighted.push(k);
		}
		const kind = weighted[Math.floor(rng() * weighted.length)] ?? "blimp";
		if (kind === "police") {
			return { kind, label: failed[0] ?? activity.working[0] ?? "UNKNOWN" };
		}
		if (kind === "rocket" || kind === "blimp") {
			return { kind, label: activity.working[0] };
		}
		return { kind };
	}

	function applyActivity(next: CityActivity): void {
		const prevWorking = new Set(activity.working);
		const prevFailed = new Set(activity.failed);
		activity = { working: [...next.working], failed: [...next.failed] };
		const newFailed = activity.failed.filter((n) => !prevFailed.has(n));
		const finished = [...prevWorking].filter((n) => !activity.working.includes(n));
		if (newFailed.length > 0) {
			forceEvent("police", newFailed[0]);
		} else if (finished.length > 0 && activity.working.length < prevWorking.size) {
			forceEvent("complete", finished[0]);
		}
		// Keep drops in step with the weather.
		if (scene !== null) {
			const want = rainCount();
			while (drops.length < want) drops.push(makeDrop(false));
			if (drops.length > want) drops.length = want;
			if (reduced) draw();
		}
	}

	function resize(): void {
		const vw = Math.max(1, window.innerWidth);
		const vh = Math.max(1, window.innerHeight);
		const scale = Math.max(2, Math.round(vw / 480));
		W = Math.max(160, Math.ceil(vw / scale));
		H = Math.max(120, Math.ceil(vh / scale));
		if (canvas.width !== W || canvas.height !== H) {
			canvas.width = W;
			canvas.height = H;
		}
		ctx.imageSmoothingEnabled = false;
		scene = buildScene(W, H);
		resetEntities();
		draw();
	}

	// ---- dynamics ----

	function update(dt: number): void {
		time += dt;
		if (scene === null) return;
		const hurry = activeEvent?.kind === "police" ? 1.9 : 1;

		// Walkers: keep the pavement as busy as the working agents deserve.
		const targetWalkers = clamp(3 + activity.working.length * 2, 3, 14);
		if (walkers.length < targetWalkers && time >= nextWalkerAt) {
			walkers.push(makeWalker(false));
			nextWalkerAt = time + 0.5 + rng() * 0.8;
		}
		const wantAgents = Math.min(activity.working.length, walkers.length);
		for (let i = 0; i < walkers.length; i++) {
			const w = walkers[i];
			if (w === undefined) continue;
			w.agent = i < wantAgents;
			w.x += w.dir * w.speed * dt * hurry;
			w.phase += dt * w.speed * 0.55 * hurry;
		}
		walkers = walkers.filter((w) => w.x > -18 && w.x < W + 18);
		if (walkers.length < wantAgents) {
			for (let i = walkers.length; i < wantAgents; i++) walkers.push(makeWalker(false));
		}

		// Spinners: traffic thickens with agent activity.
		const targetCars = clamp(1 + Math.round(activity.working.length * 1.5), 1, 9);
		if (spinners.length < targetCars && time >= nextCarAt) {
			spinners.push(makeSpinner());
			nextCarAt = time + clamp(2.8 - activity.working.length * 0.2, 0.8, 2.8) * (0.6 + rng() * 0.8);
		}
		for (const s of spinners) {
			s.x += s.vx * dt;
		}
		spinners = spinners.filter((s) => s.x > -70 && s.x < W + 70);

		// Rain.
		const wind = 14;
		for (const d of drops) {
			d.y += d.speed * dt;
			d.x -= wind * dt;
			if (d.y > H) {
				d.y = -4 - rng() * 12;
				d.x = rng() * (W + 40);
				d.bright = rng() > 0.55;
			}
		}
		const wantDrops = rainCount();
		while (drops.length < wantDrops) drops.push(makeDrop(false));
		if (drops.length > wantDrops) drops.length = wantDrops;

		// Events.
		if (activeEvent !== null) {
			if (time - activeEvent.start >= activeEvent.dur) {
				activeEvent = null;
				const queued = pendingEvents.shift();
				if (queued !== undefined) startEvent(queued.kind, queued.label);
				else nextEventAt = time + (activity.working.length > 0 ? 9 + rng() * 12 : 24 + rng() * 22);
			}
		} else if (time >= nextEventAt) {
			const queued = pendingEvents.shift() ?? pickRandomEvent();
			startEvent(queued.kind, queued.label);
		}
	}

	// ---- drawing ----

	function flickerAlpha(seed: number, t: number): number {
		const f = hash01(Math.floor(t * 7) * 13.7 + seed);
		if (f < 0.045) return 0.25;
		if (f < 0.075) return 0.6;
		return 1;
	}

	function drawClouds(t: number): void {
		if (scene === null) return;
		ctx.save();
		ctx.globalAlpha = 0.72;
		for (const c of CLOUDS) {
			const span = scene.W + 120;
			const x = ((c.x * scene.W + t * c.speed) % span) - 60;
			px(ctx, x, scene.H * c.y, Math.round(c.w * scene.W), c.h, c.color);
			px(ctx, x + 8, scene.H * c.y + c.h, Math.round(c.w * scene.W) - 16, 1, c.color);
		}
		ctx.restore();
	}

	function drawBeacons(t: number): void {
		if (scene === null) return;
		for (const b of scene.beacons) {
			const on = Math.sin(t * 2.6 + b.seed) > 0.15;
			if (!on) continue;
			px(ctx, b.x, b.y, 1, 1, "#ff3355");
			ctx.save();
			ctx.globalAlpha = 0.35;
			px(ctx, b.x - 1, b.y, 3, 1, "#ff3355");
			px(ctx, b.x, b.y - 1, 1, 3, "#ff3355");
			ctx.restore();
		}
	}

	function drawSigns(t: number): void {
		if (scene === null) return;
		for (const s of scene.signs) {
			const alpha = flickerAlpha(s.seed, t);
			ctx.save();
			ctx.globalAlpha = alpha;
			ctx.drawImage(s.canvas, s.x, s.y);
			ctx.restore();
		}
	}

	function drawWindows(t: number): void {
		if (scene === null) return;
		for (const w of scene.windows) {
			const on = hash01(Math.floor(t * 1.15 + w.seed) + w.seed * 3.1) > 0.24;
			px(ctx, w.x, w.y, 1, 1, on ? w.color : w.dark);
		}
	}

	type BoardMessage = { text: string; color: string; sub?: string; flash?: boolean };

	function eventBoardMessage(): BoardMessage | null {
		if (activeEvent === null) return null;
		const name = (activeEvent.label ?? "").toUpperCase().slice(0, 18);
		switch (activeEvent.kind) {
			case "police":
				return {
					text: "REPLICANT ALERT",
					color: NEON.red,
					sub: name ? `SUSPECT: ${name}` : undefined,
					flash: true,
				};
			case "tears":
				return { text: "TEARS IN RAIN", color: "#8fe9ff", sub: "TIME TO DIE" };
			case "complete":
				return { text: "SESSION COMPLETE", color: NEON.green, sub: name || undefined, flash: true };
			case "rocket":
				return { text: "OFF-WORLD", color: NEON.amber, sub: "COLONIES: THE FUTURE" };
			case "noodle":
				return { text: "NOODLES 24H", color: "#ffcf7a", sub: "HOT & SYNTHETIC" };
			case "traffic":
				return { text: "SKY-LANE 7", color: NEON.amber, sub: "TRAFFIC DELAYS" };
			case "drones":
				return { text: "DRONE PATROL", color: NEON.cyan, sub: "EYES IN THE SKY" };
			case "blimp":
				return { text: "OFF-WORLD", color: NEON.amber, sub: "A NEW LIFE AWAITS" };
			default:
				return null;
		}
	}

	function drawBoardMessage(bb: { x: number; y: number; w: number; h: number }, msg: BoardMessage, t: number): void {
		const blinking = msg.flash === true && Math.floor(t * 4) % 2 === 0;
		const color = blinking ? "#ffffff" : msg.color;
		let scale = 1;
		if (bb.h >= 40 && textWidth(msg.text, 2, 1) <= bb.w - 8) scale = 2;
		else if (textWidth(msg.text, 1, 1) > bb.w - 6) scale = 1;
		const hasSub = msg.sub !== undefined && msg.sub.length > 0 && bb.h >= 30;
		const total = 5 * scale + (hasSub ? 8 : 0);
		const topY = bb.y + Math.max(3, Math.round((bb.h - total) / 2));
		drawTextCentered(ctx, msg.text, bb.x + bb.w / 2, topY, color, scale, 1);
		if (hasSub && msg.sub !== undefined) {
			drawTextCentered(
				ctx,
				msg.sub.slice(0, Math.floor((bb.w - 6) / 6)),
				bb.x + bb.w / 2,
				topY + 5 * scale + 3,
				"#9fc4e8",
				1,
				1,
			);
		}
	}

	function drawBillboard(t: number): void {
		if (scene === null) return;
		const bb = scene.billboard;
		ctx.save();
		ctx.globalAlpha = 0.88;
		// Frame, with a slow neon pulse.
		px(ctx, bb.x - 2, bb.y - 2, bb.w + 4, bb.h + 4, "#0d1530");
		const pulse = Math.sin(t * 1.6) > 0 ? NEON.magenta : NEON.cyan;
		px(ctx, bb.x - 1, bb.y - 1, bb.w + 2, 1, pulse);
		px(ctx, bb.x - 1, bb.y + bb.h, bb.w + 2, 1, pulse);
		px(ctx, bb.x - 1, bb.y - 1, 1, bb.h + 2, pulse);
		px(ctx, bb.x + bb.w, bb.y - 1, 1, bb.h + 2, pulse);
		px(ctx, bb.x, bb.y, bb.w, bb.h, "#050818");
		ctx.save();
		ctx.globalAlpha = 0.22;
		for (let sy = bb.y + 1; sy < bb.y + bb.h; sy += 2) px(ctx, bb.x, sy, bb.w, 1, "#000000");
		ctx.restore();

		const eventMsg = eventBoardMessage();
		ctx.save();
		ctx.beginPath();
		ctx.rect(bb.x, bb.y, bb.w, bb.h);
		ctx.clip();
		if (eventMsg !== null) {
			drawBoardMessage(bb, eventMsg, t);
		} else {
			const working = activity.working;
			const mode = Math.floor(t / 6) % 4;
			if (mode === 0) {
				const big = bb.h >= 40;
				const title = "PI ROAM";
				drawTextCentered(ctx, title, bb.x + bb.w / 2, bb.y + (big ? 5 : 3), NEON.cyan, big ? 2 : 1, 1);
				const line = `AGENTS: ${working.length}`;
				drawTextCentered(
					ctx,
					line,
					bb.x + bb.w / 2,
					bb.y + bb.h - (big ? 12 : 9),
					working.length > 0 ? NEON.amber : "#6e86a8",
					1,
					1,
				);
				// Little activity bars.
				const bars = Math.min(8, working.length + 1);
				const bw = 4;
				const totalW = bars * (bw + 1) - 1;
				const bx = Math.round(bb.x + (bb.w - totalW) / 2);
				const by = bb.y + bb.h - (big ? 6 : 4);
				for (let i = 0; i < bars; i++) {
					const lit = i < working.length;
					const hgt = lit ? 3 + (Math.floor(t * 3 + i) % 3) : 1;
					px(
						ctx,
						bx + i * (bw + 1),
						by - hgt,
						bw,
						hgt,
						lit ? (i % 2 === 0 ? NEON.magenta : NEON.cyan) : "#24345a",
					);
				}
			} else if (mode === 1 || mode === 3) {
				const text =
					mode === 1
						? "OFF-WORLD COLONIES * TYRELL CORP * NEXUS-7 * ENJOY SYNTH-ALE * "
						: working.length > 0
							? `${working.join(" * ").toUpperCase()} * `
							: "SLEEP MODE * NO ACTIVE AGENTS * ";
				const tw = textWidth(text, 1, 1);
				const loop = Math.max(1, tw + bb.w);
				const offset = (t * 16) % loop;
				const color = mode === 1 ? NEON.amber : working.length > 0 ? NEON.green : "#6e86a8";
				drawText(ctx, text, bb.x + bb.w - offset, bb.y + Math.round((bb.h - 5) / 2), color, 1, 1);
			} else {
				// Voight-Kampff eye: an eye that watches, glances and blinks.
				const cx = bb.x + bb.w / 2;
				const cy = bb.y + Math.round(bb.h / 2) - (bb.h >= 36 ? 3 : 0);
				const ew = Math.min(Math.round(bb.w * 0.3), 26);
				const eh = Math.max(4, Math.round(ew * 0.42));
				const blink = hash01(Math.floor(t * 0.9) * 7.7) < 0.12;
				if (blink) {
					px(ctx, cx - ew, cy, ew * 2, 1, NEON.cyan);
				} else {
					for (let dx = -ew; dx <= ew; dx++) {
						const t2 = 1 - Math.abs(dx) / ew;
						const half = Math.round(eh * t2);
						if (half <= 0) continue;
						px(ctx, cx + dx, cy - half, 1, 1, NEON.cyan);
						px(ctx, cx + dx, cy + half, 1, 1, NEON.cyan);
					}
					const irisX = Math.round(cx + Math.sin(t * 1.4) * ew * 0.55);
					const irisR = Math.max(2, Math.round(eh * 0.8));
					for (let dy = -irisR; dy <= irisR; dy++) {
						const halfI = Math.round(Math.sqrt(Math.max(0, irisR * irisR - dy * dy)));
						px(ctx, irisX - halfI, cy + dy, halfI * 2 + 1, 1, NEON.magenta);
					}
					px(ctx, irisX - 1, cy - 1, 2, 2, "#050818");
				}
				if (bb.h >= 32) {
					drawTextCentered(ctx, "VOIGHT-KAMPFF", bb.x + bb.w / 2, bb.y + bb.h - 8, "#9fc4e8", 1, 1);
				}
			}
		}
		// Occasional glitch slices.
		if (hash01(Math.floor(t * 5) * 3.3) < 0.08) {
			const gy = bb.y + Math.floor(hash01(t * 11) * bb.h);
			px(ctx, bb.x, gy, bb.w, 1, "rgba(255,60,200,0.55)");
			px(
				ctx,
				bb.x + Math.floor(hash01(t * 13) * bb.w * 0.4),
				gy + 2,
				Math.round(bb.w * 0.3),
				1,
				"rgba(60,240,255,0.5)",
			);
		}
		ctx.restore();
		ctx.restore();
	}

	function drawReflections(t: number): void {
		if (scene === null) return;
		const sc = scene;
		ctx.save();
		const baseY = sc.streetY + 4;
		const maxLen = Math.round((sc.H - baseY) * 0.95);
		const reflect = (cx: number, sourceW: number, color: string, alpha: number, seed: number, len: number): void => {
			ctx.globalAlpha = alpha;
			ctx.fillStyle = color;
			for (let i = 0; i < len; i += 2) {
				const yy = baseY + i;
				if (yy >= sc.H) break;
				const wob = Math.sin(t * 2.1 + i * 0.35 + seed) * (1 + i * 0.04);
				const ww = Math.max(1, Math.round(sourceW * (1 - i / len) * 0.55));
				ctx.fillRect(Math.round(cx + wob - ww / 2), yy, ww, 1);
			}
		};
		for (const s of scene.signs) {
			if (s.y + s.h > scene.streetY) continue;
			const alpha = 0.19 * flickerAlpha(s.seed, t);
			reflect(s.x + s.w / 2, s.w, s.color, alpha, s.seed, Math.round(maxLen * 0.75));
		}
		const bb = scene.billboard;
		reflect(bb.x + bb.w / 2, bb.w * 0.8, Math.sin(t * 1.6) > 0 ? NEON.magenta : NEON.cyan, 0.11, 4.2, maxLen);
		for (const lamp of scene.lamps) {
			reflect(lamp.x, 10, "#ffd27a", 0.1, lamp.x, Math.round(maxLen * 0.45));
		}
		ctx.restore();
	}

	function drawLampGlows(t: number): void {
		if (scene === null) return;
		ctx.save();
		for (const lamp of scene.lamps) {
			const a = 0.1 + Math.sin(t * 2 + lamp.x) * 0.02;
			ctx.globalAlpha = Math.max(0.04, a);
			px(ctx, lamp.x - 4, lamp.y - 1, 9, 3, "#ffd27a");
		}
		ctx.restore();
	}

	function drawSteam(t: number): void {
		if (scene === null) return;
		const boost = activeEvent?.kind === "noodle" ? 1.6 : 1;
		ctx.save();
		ctx.fillStyle = "#9fb6d9";
		for (const v of scene.vents) {
			for (let i = 0; i < 5; i++) {
				const ph = (t * 0.32 + i / 5 + v.seed) % 1;
				const alpha = (1 - ph) * 0.3;
				if (alpha <= 0.01) continue;
				ctx.globalAlpha = alpha;
				const yy = v.y - ph * 18;
				const ww = 2 + Math.round(ph * 6);
				ctx.fillRect(v.x - Math.round(ww / 2), Math.round(yy), ww, 2);
				ctx.fillRect(v.x - Math.round(ww / 2) + 1, Math.round(yy) - 2, Math.max(1, ww - 2), 1);
			}
		}
		// The noodle stall breathes out warm steam.
		const s = scene.stall;
		for (let i = 0; i < Math.round(4 * boost); i++) {
			const ph = (t * 0.4 + i / (4 * boost)) % 1;
			const alpha = (1 - ph) * 0.2 * boost;
			ctx.globalAlpha = clamp(alpha, 0, 0.4);
			const yy = s.y - 2 - ph * 16;
			const ww = 3 + Math.round(ph * 8);
			ctx.fillRect(s.x + 13 - Math.round(ww / 2), Math.round(yy), ww, 1);
		}
		ctx.restore();
	}

	function drawRain(): void {
		if (scene === null) return;
		ctx.save();
		for (const d of drops) {
			ctx.fillStyle = d.bright ? "#5fb4dc" : "#2a6382";
			ctx.fillRect(Math.round(d.x), Math.round(d.y), 1, d.len);
		}
		ctx.restore();
	}

	function drawWalker(w: Walker, t: number): void {
		const x = Math.round(w.x);
		const y = Math.round(w.y);
		const dir = w.dir;
		const frame = Math.floor(w.phase) % 4;
		// Ground shadow.
		ctx.save();
		ctx.globalAlpha = 0.45;
		px(ctx, x - 3, y, 7, 1, "#000000");
		ctx.restore();

		// Umbrella first (above and behind the head).
		if (w.umbrella !== null) {
			const u = w.umbrella;
			px(ctx, x - 2, y - 17, 5, 1, u);
			px(ctx, x - 4, y - 16, 9, 1, u);
			px(ctx, x - 4, y - 15, 9, 1, u);
			px(ctx, x - 3, y - 17, 2, 1, "#ffffff");
			px(ctx, x + dir, y - 14, 1, 7, "#4a5c7a");
		}

		// Legs: two frames of stride.
		const legA = frame < 2 ? -2 : -1;
		const legB = frame < 2 ? 1 : 2;
		px(ctx, x + legA, y - 4, 1, 4, "#0d1224");
		px(ctx, x + legB, y - 4, 1, 4, "#0d1224");
		px(ctx, x + legA, y - 1, 2, 1, "#05070f");
		px(ctx, x + legB, y - 1, 2, 1, "#05070f");

		// Coat / torso.
		px(ctx, x - 2, y - 9, 5, 5, w.coat);
		px(ctx, x - 2, y - 9, 5, 1, "#2a3a5e");
		px(ctx, x - 3, y - 8, 1, 3, w.coat);
		px(ctx, x + 3, y - 8, 1, 3, w.coat);
		// Neon collar accent.
		px(ctx, x - 1, y - 9, 1, 1, w.accent);
		px(ctx, x + dir, y - 8, 1, 1, w.accent);

		// Head.
		px(ctx, x - 1, y - 12, 3, 3, w.skin);
		px(ctx, x - 1, y - 12, 3, 1, "#141220");
		if (w.agent) {
			// The agent's visor glows.
			px(ctx, x + (dir > 0 ? 0 : -1), y - 11, 2, 1, "#22f0ff");
		} else {
			px(ctx, x + (dir > 0 ? 1 : -1), y - 11, 1, 1, "#1a1626");
		}

		// The agent's glowing case (blinks with the city's rhythm).
		if (w.agent) {
			const blink = Math.sin(t * 5 + w.seed) > -0.3;
			const cx = x + dir * 3;
			px(ctx, cx - 1, y - 6, 3, 3, blink ? "#22f0ff" : "#146b7d");
			px(ctx, cx, y - 7, 1, 1, "#e8fbff");
		}
	}

	function drawWalkers(t: number): void {
		const sorted = [...walkers].sort((a, b) => a.y - b.y);
		for (const w of sorted) drawWalker(w, t);
	}

	function drawSpinnerSprite(
		cx: number,
		cy: number,
		dir: number,
		size: 1 | 2,
		accent: string,
		t: number,
		police = false,
		phase = 0,
	): void {
		const x = Math.round(cx);
		const y = Math.round(cy);
		const s = dir >= 0 ? 1 : -1;
		const body = police ? "#141a34" : "#1b2544";
		const light = police ? "#dfe9ff" : accent;
		if (size === 1) {
			// Trails behind the tail.
			px(ctx, x - s * 7, y + 1, 2, 1, accent);
			px(ctx, x - s * 9, y + 1, 2, 1, accent);
			// Cockpit.
			px(ctx, x - 1, y - 1, 3, 1, "#2f6088");
			px(ctx, x, y - 1, 1, 1, "#7fe6ff");
			// Hull.
			px(ctx, x - 5, y, 11, 1, body);
			px(ctx, x - 3, y, 5, 1, light);
			px(ctx, x + s * 5, y, 1, 1, police ? "#ffffff" : "#fffbe0");
			px(ctx, x - 5, y, 1, 1, NEON.red);
			// Engines beneath.
			px(ctx, x - 3, y + 1, 2, 1, accent);
			px(ctx, x + 1, y + 1, 2, 1, accent);
			if (police) {
				const flash = Math.floor(t * 9 + phase) % 2 === 0;
				px(ctx, x - 1, y - 2, 1, 1, flash ? "#ff3355" : "#3d7dff");
				px(ctx, x + 1, y - 2, 1, 1, flash ? "#3d7dff" : "#ff3355");
			}
		} else {
			// Trails.
			px(ctx, x - s * 10, y + 2, 2, 1, accent);
			px(ctx, x - s * 13, y + 2, 2, 1, accent);
			px(ctx, x - s * 16, y + 2, 2, 1, accent);
			// Canopy.
			px(ctx, x - 2, y - 2, 5, 1, "#2a587e");
			px(ctx, x - 1, y - 2, 2, 1, "#86e9ff");
			// Upper hull.
			px(ctx, x - 7, y - 1, 15, 1, "#24325c");
			// Main hull.
			px(ctx, x - 8, y, 17, 1, body);
			px(ctx, x - 5, y, 8, 1, light);
			px(ctx, x + s * 8, y, 1, 1, police ? "#ffffff" : "#fffbe0");
			px(ctx, x + s * 7, y, 1, 1, police ? "#ffffff" : "#fffbe0");
			px(ctx, x - 8, y, 1, 1, NEON.red);
			px(ctx, x - 7, y, 1, 1, NEON.red);
			// Underside engines with underglow.
			px(ctx, x - 5, y + 1, 4, 1, accent);
			px(ctx, x + 1, y + 1, 4, 1, accent);
			const glow = Math.floor(t * 8 + phase) % 2 === 0;
			px(ctx, x - 4, y + 2, 3, 1, glow ? accent : "#14203e");
			px(ctx, x + 2, y + 2, 3, 1, glow ? accent : "#14203e");
			if (police) {
				const flash = Math.floor(t * 9 + phase) % 2 === 0;
				px(ctx, x - 2, y - 3, 2, 1, flash ? "#ff3355" : "#3d7dff");
				px(ctx, x + 1, y - 3, 2, 1, flash ? "#3d7dff" : "#ff3355");
			}
		}
	}

	function drawSpinners(t: number): void {
		for (const s of spinners) {
			const y = s.baseY + Math.sin(t * 1.7 + s.bobPhase) * s.bobAmp;
			drawSpinnerSprite(s.x, y, s.vx >= 0 ? 1 : -1, s.size, s.accent, t, false, s.bobPhase);
		}
	}

	function drawSpotlight(fromX: number, fromY: number, toX: number, width: number, alpha: number): void {
		if (scene === null) return;
		const groundY = Math.round(scene.streetY + 10);
		ctx.save();
		ctx.globalAlpha = alpha;
		ctx.fillStyle = "#cfeeff";
		ctx.beginPath();
		ctx.moveTo(Math.round(fromX), Math.round(fromY));
		ctx.lineTo(Math.round(toX - width), groundY);
		ctx.lineTo(Math.round(toX + width), groundY);
		ctx.closePath();
		ctx.fill();
		ctx.restore();
		ctx.save();
		ctx.globalAlpha = alpha * 1.2;
		px(ctx, toX - width, groundY, width * 2, 2, "#cfeeff");
		ctx.restore();
	}

	function drawEventSky(t: number): void {
		if (scene === null || activeEvent === null) return;
		const ev = activeEvent;
		const p = clamp((t - ev.start) / ev.dur, 0, 1);
		switch (ev.kind) {
			case "blimp": {
				const len = clamp(Math.round(scene.W * 0.24), 34, 54);
				const h = Math.max(8, Math.round(len * 0.26));
				const x0 = Math.round(-len - 12 + p * (scene.W + len * 2 + 24));
				const y0 = Math.round(scene.H * 0.15 + Math.sin(t * 1.3) * 2);
				const cx = x0 + Math.round(len / 2);
				// Hull as an ellipse.
				for (let dy = 0; dy < h; dy++) {
					const ny = (dy - (h - 1) / 2) / (h / 2);
					const half = Math.round((len / 2) * Math.sqrt(Math.max(0, 1 - ny * ny)));
					px(ctx, cx - half, y0 + dy, half * 2, 1, dy < 2 ? "#33427a" : "#1a2244");
					if (dy === h - 1) px(ctx, cx - half + 2, y0 + dy, half * 2 - 4, 1, NEON.magenta);
				}
				// Tail fins.
				px(ctx, x0, y0 - 1, 3, 2, "#2a3768");
				px(ctx, x0 + 1, y0 + h, 3, 2, "#2a3768");
				// Gondola.
				px(ctx, cx - 4, y0 + h, 8, 2, "#101730");
				px(ctx, cx - 3, y0 + h, 1, 1, "#ffcf7a");
				px(ctx, cx, y0 + h, 1, 1, "#ffcf7a");
				px(ctx, cx + 2, y0 + h, 1, 1, "#ffcf7a");
				// LED side panel with a scrolling slogan.
				const pw = Math.min(len - 14, 28);
				const ph = 5;
				const pxx = cx - Math.round(pw / 2);
				const pyy = y0 + Math.round(h / 2) - 2;
				px(ctx, pxx - 1, pyy - 1, pw + 2, ph + 2, "#0a0f22");
				px(ctx, pxx, pyy, pw, ph, "#050818");
				const slogans = ["OFF-WORLD", "TYRELL CORP", "NEXUS-7", "SYNTH-ALE", "PI ROAM"];
				const slogan = slogans[Math.floor(t / 4) % slogans.length] ?? "OFF-WORLD";
				const str = `${slogan} * `;
				const tw = textWidth(str, 1, 1);
				ctx.save();
				ctx.beginPath();
				ctx.rect(pxx, pyy, pw, ph);
				ctx.clip();
				drawText(ctx, str, pxx + pw - ((t * 12) % Math.max(1, tw)), pyy, NEON.amber, 1, 1);
				ctx.restore();
				// Searchlight sweeping down.
				const swing = Math.sin(t * 0.8) * scene.W * 0.16;
				drawSpotlight(cx, y0 + h + 1, cx + swing, 18, 0.08);
				break;
			}
			case "police": {
				// The spinner enters, hovers over the street, then leaves.
				let cx: number;
				let cy: number;
				if (p < 0.15) {
					cx = scene.W + 20 - (p / 0.15) * (scene.W * 0.42);
					cy = scene.H * 0.24;
				} else if (p < 0.86) {
					cx = scene.W * 0.58 + Math.sin(t * 0.9) * 10;
					cy = scene.H * 0.27 + Math.sin(t * 1.6) * 2;
				} else {
					cx = scene.W * 0.58 - ((p - 0.86) / 0.14) * (scene.W * 0.7);
					cy = scene.H * 0.25;
				}
				const sweepX = scene.W * 0.5 + Math.sin(t * 1.7) * scene.W * 0.28;
				drawSpotlight(cx, cy + 4, sweepX, 16, 0.1);
				drawSpinnerSprite(cx, cy, cx > scene.W * 0.58 ? -1 : 1, 2, "#ff3355", t, true, ev.seed);
				// Flashing wash over the whole city.
				const flash = Math.floor(t * 9) % 2 === 0;
				ctx.save();
				ctx.globalAlpha = 0.035;
				ctx.fillStyle = flash ? "#ff3355" : "#3d7dff";
				ctx.fillRect(0, 0, scene.W, scene.H);
				ctx.restore();
				break;
			}
			case "rocket": {
				const launchX = Math.round(scene.W * 0.86);
				const groundY = scene.streetY - 8;
				const eased = p * p * (3 - 2 * p);
				const rocketY = Math.round(groundY - eased * (groundY + 16));
				// Exhaust plume.
				for (let i = 0; i < 5; i++) {
					const ty = rocketY + 4 + i * 3;
					if (ty > groundY + 4) break;
					px(ctx, launchX - 1, ty, 3, 2, i === 0 ? "#fff7d0" : i < 2 ? "#ffd166" : "#ff7a3d");
					ctx.save();
					ctx.globalAlpha = 0.35;
					px(ctx, launchX - 2 - i, ty, 5 + i * 2, 1, "#9fb6d9");
					ctx.restore();
				}
				px(ctx, launchX, rocketY, 1, 5, "#e8fbff");
				px(ctx, launchX, rocketY + 5, 1, 2, NEON.cyan);
				if (p < 0.35) {
					ctx.save();
					ctx.globalAlpha = 0.5 * (1 - p / 0.35);
					px(ctx, launchX - 6, groundY - 2, 13, 4, "#ffb000");
					ctx.restore();
				}
				if (p > 0.9) {
					const r = Math.round((p - 0.9) * 60) + 2;
					px(ctx, launchX - r, rocketY, r * 2 + 1, 1, "#ffffff");
					px(ctx, launchX, rocketY - r, 1, r * 2 + 1, "#ffffff");
				}
				break;
			}
			case "drones": {
				const leadX = -12 + p * (scene.W + 24);
				const leadY = scene.H * 0.24 + Math.sin(t * 1.1) * scene.H * 0.03;
				for (let i = 0; i < DRONE_FORMATION.length; i++) {
					const off = DRONE_FORMATION[i] ?? [0, 0];
					const dx = Math.round(leadX + (off[0] ?? 0) + Math.sin(t * 2 + i) * 1.5);
					const dy = Math.round(leadY + (off[1] ?? 0) + Math.cos(t * 1.6 + i * 0.7) * 1.5);
					px(ctx, dx - 1, dy, 3, 1, "#232f52");
					px(ctx, dx, dy - 1, 1, 2, "#3d4d7d");
					const blink = Math.floor(t * 6 + i) % 2 === 0;
					px(ctx, dx, dy + 1, 1, 1, blink ? (i % 2 === 0 ? NEON.cyan : NEON.magenta) : "#173048");
				}
				break;
			}
			case "unicorn": {
				const ux = Math.round(-14 + p * (scene.W + 28));
				const uy = Math.round(scene.H * 0.32 + Math.sin(t * 0.9) * scene.H * 0.05);
				for (let ry = 0; ry < UNICORN.length; ry++) {
					const row = UNICORN[ry] ?? "";
					for (let rx = 0; rx < row.length; rx++) {
						if (row[rx] !== "W") continue;
						px(ctx, ux + rx, uy + ry, 1, 1, ry < 2 ? "#ffffff" : "#bfe9ff");
					}
				}
				// Glints and drifting sparkles.
				px(ctx, ux + 5, uy - 1, 1, 1, "#ffffff");
				for (let i = 0; i < 6; i++) {
					const sx = ux - 4 - i * 3;
					const sy = uy + 3 + Math.sin(t * 2 + i * 1.4) * 3;
					if (hash01(Math.floor(t * 4) + i * 3.3) > 0.4)
						px(ctx, sx, sy, 1, 1, i % 2 === 0 ? "#ff8ae6" : "#8fe9ff");
				}
				break;
			}
			case "lightning": {
				const phase = t - ev.start;
				if (phase < 0.22) {
					const startX = Math.round(scene.W * (0.25 + hash01(ev.seed) * 0.5));
					let bx = startX;
					const bottom = scene.streetY - 6;
					for (let y = 0; y < bottom; y += 2) {
						const step = (hash01(ev.seed + y * 0.37 + lightningSeed) - 0.5) * 6;
						bx = Math.round(clamp(bx + step, 4, scene.W - 4));
						px(ctx, bx, y, 1, 2, phase < 0.1 ? "#f2fbff" : "#a8d8ff");
						if (y % 14 === 0 && y > 10) {
							const bxr = clamp(bx + 4, 0, scene.W - 1);
							px(ctx, bxr, y, 1, 4, "#a8d8ff");
						}
					}
				}
				if (phase < 0.12) {
					ctx.save();
					ctx.globalAlpha = 0.16 * (1 - phase / 0.12);
					px(ctx, 0, 0, scene.W, scene.H, "#cfe6ff");
					ctx.restore();
				}
				break;
			}
			case "complete": {
				// Fireworks over the skyline: two expanding pixel bursts.
				ctx.save();
				const bursts = [
					{ x: scene.W * 0.7, y: scene.H * 0.22, color: NEON.magenta, delay: 0 },
					{ x: scene.W * 0.33, y: scene.H * 0.16, color: NEON.cyan, delay: 0.22 },
					{ x: scene.W * 0.52, y: scene.H * 0.3, color: NEON.amber, delay: 0.42 },
				];
				for (const b of bursts) {
					const bp = (t - ev.start) / ev.dur - b.delay;
					if (bp < 0 || bp > 0.34) continue;
					const rp = bp / 0.34;
					ctx.globalAlpha = 1 - rp * 0.9;
					const radius = 3 + rp * scene.W * 0.09;
					for (let i = 0; i < 18; i++) {
						const ang = (i / 18) * Math.PI * 2;
						const rx = Math.round(b.x + Math.cos(ang) * radius);
						const ry = Math.round(b.y + Math.sin(ang) * radius * 0.75);
						px(ctx, rx, ry, 1, 1, b.color);
						if (i % 3 === 0)
							px(
								ctx,
								Math.round(b.x + Math.cos(ang) * radius * 0.62),
								Math.round(b.y + Math.sin(ang) * radius * 0.46),
								1,
								1,
								b.color,
							);
					}
				}
				ctx.restore();
				// A spinner streaks upward in celebration.
				if (p < 0.5) {
					const rise = p / 0.5;
					const sx = scene.W * 0.32;
					const sy = scene.streetY + 6 - rise * (scene.H * 0.55);
					px(ctx, sx, sy, 2, 3, "#e8fbff");
					for (let i = 1; i <= 5; i++) {
						px(ctx, sx, Math.round(sy + i * 4), 1 + (i % 2), 2, i < 3 ? NEON.cyan : "#16506a");
					}
				}
				break;
			}
			default:
				break;
		}
	}

	function drawEventGround(t: number): void {
		if (scene === null || activeEvent === null) return;
		const ev = activeEvent;
		const p = clamp((t - ev.start) / ev.dur, 0, 1);
		if (ev.kind === "noodle") {
			const s = scene.stall;
			const glow = 0.16 + Math.sin(t * 4) * 0.05;
			ctx.save();
			ctx.globalAlpha = clamp(glow, 0, 0.4);
			px(ctx, s.x - 4, s.y - 4, 34, 16, "#ffb000");
			ctx.restore();
		}
		if (ev.kind === "tears") {
			ctx.save();
			ctx.globalAlpha = 0.12 + p * 0.04;
			px(ctx, 0, scene.streetY - 14, scene.W, 20, "#2a3a7a");
			ctx.restore();
		}
	}

	function draw(): void {
		if (scene === null) return;
		ctx.imageSmoothingEnabled = false;
		ctx.globalAlpha = 1;
		ctx.drawImage(scene.sky, 0, 0);
		drawClouds(time);
		ctx.drawImage(scene.far, 0, 0);
		ctx.drawImage(scene.mid, 0, 0);
		drawWindows(time);
		drawBeacons(time);
		drawSigns(time);
		drawBillboard(time);
		drawEventSky(time);
		ctx.drawImage(scene.ground, 0, 0);
		drawLampGlows(time);
		drawReflections(time);
		drawSteam(time);
		drawWalkers(time);
		drawSpinners(time);
		drawEventGround(time);
		drawRain();
	}

	function frame(now: number): void {
		if (destroyed) return;
		raf = requestAnimationFrame(frame);
		if (document.hidden) {
			last = now;
			return;
		}
		if (last === 0) last = now;
		const delta = Math.min(120, now - last);
		last = now;
		acc += delta;
		if (acc < STEP_MS) return;
		const step = acc / 1000;
		acc = 0;
		update(step);
		draw();
	}

	function onVisibility(): void {
		last = 0;
		acc = 0;
	}

	function start(): void {
		if (reduced) {
			draw();
			return;
		}
		raf = requestAnimationFrame(frame);
		window.addEventListener("resize", resize);
		document.addEventListener("visibilitychange", onVisibility);
	}

	resize();
	start();

	return {
		setActivity(next: CityActivity) {
			if (destroyed) return;
			applyActivity(next);
		},
		destroy() {
			destroyed = true;
			cancelAnimationFrame(raf);
			window.removeEventListener("resize", resize);
			document.removeEventListener("visibilitychange", onVisibility);
		},
	};
}

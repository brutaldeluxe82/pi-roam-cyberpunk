// A 5x5 pixel font for the city's neon signs and billboard: crisp glyphs drawn pixel by pixel on the low-resolution
// canvas. Glyphs are five rows of five characters, `#` lit and `.` dark.

export const GLYPHS: Record<string, string> = {
	A: ".###./#...#/#####/#...#/#...#",
	B: "####./#...#/####./#...#/####.",
	C: ".####/#..../#..../#..../.####",
	D: "####./#...#/#...#/#...#/####.",
	E: "#####/#..../####./#..../#####",
	F: "#####/#..../####./#..../#....",
	G: ".####/#..../#..##/#...#/.###.",
	H: "#...#/#...#/#####/#...#/#...#",
	I: "#####/..#../..#../..#../#####",
	J: "..###/...#./...#./#..#./.##..",
	K: "#...#/#..#./###../#..#./#...#",
	L: "#..../#..../#..../#..../#####",
	M: "#...#/##.##/#.#.#/#...#/#...#",
	N: "#...#/##..#/#.#.#/#..##/#...#",
	O: ".###./#...#/#...#/#...#/.###.",
	P: "####./#...#/####./#..../#....",
	Q: ".###./#...#/#.#.#/#..#./.##.#",
	R: "####./#...#/####./#..#./#...#",
	S: ".####/#..../.###./....#/####.",
	T: "#####/..#../..#../..#../..#..",
	U: "#...#/#...#/#...#/#...#/.###.",
	V: "#...#/#...#/#...#/.#.#./..#..",
	W: "#...#/#...#/#.#.#/##.##/#...#",
	X: "#...#/.#.#./..#../.#.#./#...#",
	Y: "#...#/.#.#./..#../..#../..#..",
	Z: "#####/...#./..#../.#.../#####",
	"0": ".###./#..##/#.#.#/##..#/.###.",
	"1": "..#../.##../..#../..#../.###.",
	"2": ".###./#...#/..##./.#.../#####",
	"3": "####./....#/.###./....#/####.",
	"4": "#..#./#..#./#####/...#./...#.",
	"5": "#####/#..../####./....#/####.",
	"6": ".###./#..../####./#...#/.###.",
	"7": "#####/....#/...#./..#../..#..",
	"8": ".###./#...#/.###./#...#/.###.",
	"9": ".###./#...#/.####/....#/.###.",
	":": "...../..#../...../..#../.....",
	"-": "...../...../#####/...../.....",
	".": "...../...../...../...../..#..",
	",": "...../...../...../..#../.#...",
	"/": "....#/...#./..#../.#.../#....",
	"!": "..#../..#../..#../...../..#..",
	"?": ".###./#...#/..##./...../..#..",
	">": "#..../.#.../..#../.#.../#....",
	"<": "....#/...#./..#../...#./....#",
	"*": "...../#.#.#/.###./#.#.#/.....",
	"+": "...../..#../.###./..#../.....",
	"=": "...../#####/...../#####/.....",
	"#": ".#.#./#####/.#.#./#####/.#.#.",
	"'": "..#../..#../...../...../.....",
	"(": "...#./..#../..#../..#../...#.",
	")": ".#.../..#../..#../..#../.#...",
	"&": ".##../#.#../.###./#.#.#/.##.#",
	" ": "...../...../...../...../.....",
	"@": ".###./#...#/#.###/#..../.###.",
	_: "...../...../...../...../#####",
	"%": "##..#/##.#./..#../.#.##/#..##",
};

/** The width in pixels of `text` drawn at `scale` (scaled 5 px glyphs, `gap` px between characters). */
export function textWidth(text: string, scale = 1, gap = 1): number {
	return text.length === 0 ? 0 : (text.length * 5 + (text.length - 1) * gap) * scale;
}

/** Draws `text` upper-cased at `x, y` in `color`; returns the x just past its end. */
export function drawText(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	y: number,
	color: string,
	scale = 1,
	gap = 1,
): number {
	ctx.fillStyle = color;
	let cx = Math.round(x);
	const top = Math.round(y);
	for (const ch of text.toUpperCase()) {
		const glyph = GLYPHS[ch] ?? GLYPHS["?"];
		if (glyph !== undefined) {
			const rows = glyph.split("/");
			for (let ry = 0; ry < rows.length; ry++) {
				const row = rows[ry] ?? "";
				for (let rx = 0; rx < row.length; rx++) {
					if (row[rx] === "#") {
						ctx.fillRect(cx + rx * scale, top + ry * scale, scale, scale);
					}
				}
			}
		}
		cx += (5 + gap) * scale;
	}
	return cx;
}

/** Draws `text` centred horizontally around `centerX`. */
export function drawTextCentered(
	ctx: CanvasRenderingContext2D,
	text: string,
	centerX: number,
	y: number,
	color: string,
	scale = 1,
	gap = 1,
): void {
	drawText(ctx, text, Math.round(centerX - textWidth(text, scale, gap) / 2), y, color, scale, gap);
}

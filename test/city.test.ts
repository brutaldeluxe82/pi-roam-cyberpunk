// The city engine without a browser: a stubbed canvas context and window drive three simulated minutes of the loop,
// through working sessions, a failure and a finish, so every event branch draws without throwing.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { createCity } from "../city.ts";

function stubContext(): CanvasRenderingContext2D {
	const target: Record<string, unknown> = {
		globalAlpha: 1,
		fillStyle: "#000",
		imageSmoothingEnabled: false,
	};
	return new Proxy(target, {
		get(obj, key) {
			if (typeof key === "string" && key in obj) return obj[key];
			return () => {};
		},
		set(obj, key, value) {
			obj[String(key)] = value;
			return true;
		},
	}) as unknown as CanvasRenderingContext2D;
}

function stubCanvas(width = 1, height = 1): HTMLCanvasElement {
	const context = stubContext();
	return {
		width,
		height,
		getContext: () => context,
	} as unknown as HTMLCanvasElement;
}

type Globals = {
	window?: unknown;
	document?: unknown;
	requestAnimationFrame?: unknown;
	cancelAnimationFrame?: unknown;
};

const saved: Globals = {};
let frame: ((now: number) => void) | undefined;

before(() => {
	const keys: (keyof Globals)[] = ["window", "document", "requestAnimationFrame", "cancelAnimationFrame"];
	for (const k of keys) saved[k] = (globalThis as Record<string, unknown>)[k];
	(globalThis as Record<string, unknown>).window = {
		innerWidth: 1280,
		innerHeight: 900,
		matchMedia: () => ({ matches: false }),
		addEventListener: () => {},
		removeEventListener: () => {},
	};
	(globalThis as Record<string, unknown>).document = {
		hidden: false,
		createElement: () => stubCanvas(),
		addEventListener: () => {},
		removeEventListener: () => {},
	};
	(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (now: number) => void) => {
		frame = cb;
		return 1;
	};
	(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {};
});

after(() => {
	for (const [k, v] of Object.entries(saved)) {
		if (v === undefined) delete (globalThis as Record<string, unknown>)[k];
		else (globalThis as Record<string, unknown>)[k] = v;
	}
});

it("animates through events without throwing", () => {
	const canvas = stubCanvas();
	const city = createCity(canvas);
	assert.equal(canvas.width, 427);
	assert.equal(canvas.height, 300);
	city.setActivity({ working: ["Fix login", "Night city"], failed: [] });
	let now = 0;
	const tick = (n: number) => {
		for (let i = 0; i < n; i++) {
			now += 17;
			frame?.(now);
		}
	};
	// A working city for a simulated minute, then a failure, then a finish, then an empty city for two more minutes.
	tick(60 * 60);
	city.setActivity({ working: ["Fix login"], failed: ["Night city"] });
	tick(30 * 60);
	city.setActivity({ working: [], failed: [] });
	tick(120 * 60);
	city.destroy();
});

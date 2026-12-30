// The theme's data: the Selection the city watches (working and failed sessions, anywhere below Global) and the pixel
// font every glyph of which is a 5×5 bitmap.
import assert from "node:assert/strict";
import { it } from "node:test";
import { ActiveSessions } from "../active.ts";
import { GLYPHS, textWidth } from "../font.ts";

it("watches working and failed sessions at any depth", () => {
	assert.equal(ActiveSessions.name, "olly.cyberpunk.active-sessions");
	assert.equal(ActiveSessions.spec.depth, "everything");
	assert.deepEqual(ActiveSessions.spec.rows, { kind: "all" });
	assert.deepEqual(ActiveSessions.spec.where, { op: "attention", values: ["working", "failed"] });
});

it("draws every glyph as five rows of five cells", () => {
	for (const [ch, glyph] of Object.entries(GLYPHS)) {
		const rows = glyph.split("/");
		assert.equal(rows.length, 5, `${ch} has five rows`);
		for (const row of rows) assert.equal(row.length, 5, `${ch}'s row "${row}" has five cells`);
	}
	assert.equal(textWidth("AB", 1, 1), 11);
	assert.equal(textWidth("AB", 2, 1), 22);
	assert.equal(textWidth("", 1, 1), 0);
});

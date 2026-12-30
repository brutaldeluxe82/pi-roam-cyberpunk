// The cyberpunk city on the page: one page hold draws the canvas backdrop behind every view, turns the page's colour
// tokens neon and feeds the city the sessions whose agents are working (or have failed). The city reacts in its
// background: more people and spinners while sessions run, a police sweep on a failure, fireworks on a finish.

import { defineFacet, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { pageHold, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import { ActiveSessions, SESSION_KIND } from "./active.ts";
import styles from "./backdrop.module.css";
import { type CityHandle, createCity } from "./city.ts";
import "./cyberpunk.css";

/** The page-wide screen name of the selection hold, so one hold serves it across navigations. */
const SCREEN = { screen: "pi.page" } as const;

const NO_ROWS = [] as const;

export default defineFacet((_host, self) => {
	pageHold(self, CyberpunkCity);
});

/** The city behind the page: the canvas, the theme attribute and the activity feed. */
function CyberpunkCity() {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const cityRef = useRef<CityHandle | null>(null);
	const active = useSelection(ActiveSessions, { workspace: PI_WORKSPACE, ...SCREEN });
	const rows = active.kind === "ready" ? active.rows : NO_ROWS;
	const sessions = rows.filter((row) => row.kind === SESSION_KIND);
	const working = sessions.filter((row) => row.attention === "working").map((row) => row.name);
	const failed = sessions.filter((row) => row.attention === "failed").map((row) => row.name);
	// A stable string so the city is fed only when the set of active sessions changes, not on every render.
	const signature = JSON.stringify([working, failed]);

	useEffect(() => {
		const root = document.documentElement;
		root.dataset.cyberpunk = "";
		return () => {
			delete root.dataset.cyberpunk;
		};
	}, []);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (canvas === null) return;
		const city = createCity(canvas);
		cityRef.current = city;
		return () => {
			city.destroy();
			cityRef.current = null;
		};
	}, []);

	useEffect(() => {
		const parsed = JSON.parse(signature) as [string[], string[]];
		cityRef.current?.setActivity({ working: parsed[0], failed: parsed[1] });
	}, [signature]);

	return (
		<div aria-hidden className={styles.backdrop} data-cyberpunk-backdrop="">
			<canvas ref={canvasRef} className={styles.canvas} />
		</div>
	);
}

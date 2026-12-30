// The Selection the city watches: every session anywhere below Global that is working or has failed. Shared by the
// server (which serves it) and the page (which names it); not part of the plugin's contract.

import { attention } from "@earendil-works/pi-roam/v1";
import { cyberpunkPlugin } from "./plugin.ts";

/** The session kind's name, matched on the page: a third-party plugin may not import the sessions plugin's tokens. */
export const SESSION_KIND = "pi.sessions.session";

/**
 * Every row anywhere below Global whose attention is working or failed, the newest activity first. Attention working
 * and failed is a session's own, and the page keeps only rows of the session kind (SESSION_KIND).
 */
export const ActiveSessions = cyberpunkPlugin.selection("active-sessions", {
	kinds: "all",
	depth: "everything",
	where: attention("working", "failed"),
	sort: [{ by: "touchedAt", dir: "desc" }],
});

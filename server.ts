// The server side of the theme: one Selection the page reads to see which agent sessions are in progress.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { ActiveSessions } from "./active.ts";

export default defineFacet((host) => {
	serveSelections(host, [ActiveSessions]);
});

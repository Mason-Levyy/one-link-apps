/** The app this repository deploys. Replace the files in this folder to make your
 * own. test/sample-app shows one that also has services and tools. */

import type { App } from "../src/app";
import about from "./app.json";
import ask from "./ask.txt";
import create from "./create.txt";
import guide from "./guide.txt";
import page from "./page.html";
import release from "./release.json";

const app: App = { about, page, ask, create, guide, release };
export default app;

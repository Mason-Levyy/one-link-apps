/** Reading Nook: a reading tracker with no outside services. Everything it knows is
 * in the page's saved data. */

import { defineApp } from "../../sdk";
import about from "./app.json";
import ask from "./ask.txt";
import create from "./create.txt";
import guide from "./guide.txt";
import page from "./page.html";
import release from "./release.json";

export default defineApp({ about, page, ask, create, guide, release });

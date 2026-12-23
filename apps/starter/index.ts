/** Starter: one page, and nothing outside it. */

import { defineApp } from "../../sdk";
import about from "./app.json";
import ask from "./ask.txt";
import create from "./create.txt";
import guide from "./guide.txt";
import page from "./page.html";
import release from "./release.json";

export default defineApp({ about, page, ask, create, guide, release });

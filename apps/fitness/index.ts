/** Fit Coach: a training coach that reads two outside services. This is the main
 * example. People pick the services they use and sign in to each. */

import { defineApp } from "../../sdk";
import about from "./app.json";
import ask from "./ask.txt";
import create from "./create.txt";
import { dietingApp } from "./dieting-app";
import { googleHealth } from "./google-health";
import guide from "./guide.txt";
import page from "./page.html";
import release from "./release.json";

export default defineApp({
  about,
  page,
  ask,
  create,
  guide,
  release,
  services: { "google-health": googleHealth, "dieting-app": dietingApp },
});

/** Sleep, recovery, steps and workouts from a Fitbit, through Google's official
 * Google Health API. Google's own screen grants the access, so it has no form. */

import type { Service } from "../../../sdk";
import { registerHealthTools } from "./tools";

export const googleHealth: Service = {
  name: "Google Health",
  about: "Sleep, recovery, steps and workouts from a Fitbit",
  googleScopes: ["sleep", "activity_and_fitness", "health_metrics_and_measurements"].map(
    (name) => `https://www.googleapis.com/auth/googlehealth.${name}.readonly`,
  ),
  tools: (server, { googleToken, timeZone, link }) =>
    registerHealthTools(server, { googleToken, timeZone, link }),
};

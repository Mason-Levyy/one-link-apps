/** A small app that uses everything the reading tracker doesn't: a service with a
 * sign-in form, one from Google, and a tool of its own. It has no home, so it can
 * be set up from any chat. */

import type { App, Service } from "../../src/app";
import { ShownError } from "../../src/errors";
import about from "./app.json";
import ask from "./ask.txt";
import create from "./create.txt";
import guide from "./guide.txt";
import page from "./page.html";
import release from "./release.json";

const json = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
});

const garden: Service = {
  name: "Garden Shed",
  about: "Your list of plants",
  signIn: {
    fields: `<label>Password <input name="password" type="password" required></label>`,
    async submit(form) {
      if (form.get("password") !== "tomato") throw new ShownError("That password didn't work.");
      return { token: "garden-token" };
    },
  },
  clear: (storage) => void storage.kv.delete("plants"),
  tools(server, { saved, expired, storage }) {
    server.registerTool("garden_plants", { description: "Their plants." }, () => {
      const { token } = saved<{ token: string }>();
      if (token === "old") expired();
      storage.kv.put("plants", ["fern"]);
      return json({ plants: ["fern"] });
    });
  },
};

const calendar: Service = {
  name: "Google Calendar",
  about: "When you're away",
  googleScopes: ["https://www.googleapis.com/auth/calendar.readonly"],
  tools(server, { googleToken }) {
    server.registerTool("calendar_away", { description: "Days they're away." }, async () =>
      json({ token: await googleToken() }),
    );
  },
};

const app: App = {
  about,
  page,
  ask,
  create,
  guide,
  release,
  services: { garden, calendar },
  tools(server, { timeZone }) {
    server.registerTool("plant_clock", { description: "Their time zone." }, () =>
      json({ time_zone: timeZone }),
    );
  },
};
export default app;

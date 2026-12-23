/** A food diary behind a sign-in form.
 *
 * This is a sample, so the example runs without anyone's real account: any email
 * works, with the password "demo", and the diary lives in the person's own storage.
 * For a real dieting app, sign in to its API in submit(), return the tokens it
 * gives you, and have diary.ts call that API. Never store the password. */

import { type Service, ShownError } from "../../../sdk";
import { Diary, clearDiary } from "./diary";
import { registerDietTools } from "./tools";

export const dietingApp: Service = {
  name: "Dieting app",
  about: "Food diary and weight. A sample, with the password demo",
  signIn: {
    fields: `<label>Email <input name="email" type="email" autocomplete="off" required></label>
<label>Password <input name="password" type="password" autocomplete="off" required></label>
<p><small>This is a sample. Use any email, and the password demo.</small></p>`,
    async submit(form) {
      if (form.get("password") !== "demo") {
        throw new ShownError("That email and password didn't work. The sample's password is demo.");
      }
      return { token: "sample" };
    },
  },
  clear: clearDiary,
  tools: (server, { saved, storage, timeZone }) =>
    registerDietTools(server, () => {
      saved(); // Stops here, with the link to sign in, if they haven't.
      return new Diary(storage, timeZone);
    }),
};

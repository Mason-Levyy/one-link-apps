/** Who may use this app: one invite per person, made by the owner. The first
 * Google account to sign up with an invite keeps it. */

import type { Box } from "./host";

export interface Invite {
  code: string;
  name: string;
  /** The address of the account that joined with it. */
  email: string | null;
}

/** An invite is under invite/<code>. Once used, who used it is under taken/<code>,
 * and the code under guest/<person>. */
interface Made {
  name: string;
  at: number;
}
interface Taken {
  person: string;
  email: string;
}

export type Guests = Pick<GuestList, "invite" | "invites" | "has" | "admit" | "cancel">;

const CODE = /^[\w-]{22}$/;

/** Checked before anything is looked up, so guesses cost next to nothing. */
export const looksLikeCode = (code: string) => CODE.test(code);

/** The code in an invite link, a connector address or on its own. */
export function codeFrom(text: string): string | null {
  const last = text.trim().split("/").at(-1) ?? "";
  return looksLikeCode(last) ? last : null;
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export class GuestList {
  constructor(private readonly box: Box) {}

  async invite(name: string): Promise<void> {
    const made: Made = { name: name.trim().slice(0, 60) || "Guest", at: Date.now() };
    await this.box.put(`invite/${newCode()}`, made);
  }

  /** Newest first. */
  async invites(): Promise<Invite[]> {
    const [made, taken] = await Promise.all([
      this.box.list<Made>("invite/"),
      this.box.list<Taken>("taken/"),
    ]);
    return [...made]
      .sort(([, a], [, b]) => b.at - a.at)
      .map(([key, { name }]) => {
        const code = key.slice("invite/".length);
        return { code, name, email: taken.get(`taken/${code}`)?.email ?? null };
      });
  }

  async has(code: string): Promise<boolean> {
    return (await this.box.get(`invite/${code}`)) !== undefined;
  }

  /** Lets in a guest who already joined, or one whose invite is still unused. */
  async admit(person: string, email: string, code: string | null): Promise<boolean> {
    if ((await this.box.get(`guest/${person}`)) !== undefined) return true;
    if (code === null || !(await this.has(code))) return false;
    if (!(await this.box.putNew(`taken/${code}`, { person, email } satisfies Taken))) return false;
    await this.box.put(`guest/${person}`, code);
    // It may have been cancelled in the meantime.
    if (await this.has(code)) return true;
    await this.cancel(code);
    return false;
  }

  /** Returns the person who had joined with the invite, if anyone had. */
  async cancel(code: string): Promise<string | null> {
    await this.box.delete(`invite/${code}`);
    const taken = await this.box.get<Taken>(`taken/${code}`);
    if (!taken) return null;
    await this.box.delete(`guest/${taken.person}`);
    await this.box.delete(`taken/${code}`);
    return taken.person;
  }
}

/** Who may use this Worker: one invite per person, made by the owner. The first
 * Google account to sign up with an invite keeps it. */

import { DurableObject } from "cloudflare:workers";

export interface Invite extends Record<string, SqlStorageValue> {
  code: string;
  name: string;
  person: string | null;
  email: string | null;
}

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

export class GuestList extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS invites (code TEXT PRIMARY KEY, name TEXT, person TEXT UNIQUE, email TEXT)",
    );
  }

  invite(name: string): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO invites (code, name) VALUES (?, ?)",
      newCode(),
      name.trim().slice(0, 60) || "Guest",
    );
  }

  invites(): Invite[] {
    return this.ctx.storage.sql
      .exec<Invite>("SELECT code, name, person, email FROM invites ORDER BY rowid DESC")
      .toArray();
  }

  has(code: string): boolean {
    return this.find("code", code) !== undefined;
  }

  /** Lets in a guest who already joined, or one whose invite is still unused. */
  admit(person: string, email: string, code: string | null): boolean {
    if (this.find("person", person)) return true;
    const invite = code === null ? undefined : this.find("code", code);
    if (!invite || invite.person) return false;
    this.ctx.storage.sql.exec(
      "UPDATE invites SET person = ?, email = ? WHERE code = ?",
      person,
      email,
      invite.code,
    );
    return true;
  }

  /** Returns the person who had joined with the invite, if anyone had. */
  cancel(code: string): string | null {
    const invite = this.find("code", code);
    this.ctx.storage.sql.exec("DELETE FROM invites WHERE code = ?", code);
    return invite?.person ?? null;
  }

  private find(column: "code" | "person", value: string): Invite | undefined {
    return this.ctx.storage.sql
      .exec<Invite>(`SELECT code, name, person, email FROM invites WHERE ${column} = ?`, value)
      .toArray()[0];
  }
}

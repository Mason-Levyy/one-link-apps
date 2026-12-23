/** Turns Node's requests into web ones, for any host that runs Node. */

import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import type { Host } from "../../sdk/host";
import { serve } from "../../sdk/server";

const MOST_BYTES = 4_000_000;

async function read(message: IncomingMessage): Promise<Uint8Array<ArrayBuffer> | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of message) {
    size += chunk.length;
    if (size > MOST_BYTES) return null;
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

/** `origin` is the address people use, like https://app.example.com. */
export function listener(host: Host, origin: (message: IncomingMessage) => string) {
  return async (message: IncomingMessage, answer: ServerResponse): Promise<void> => {
    try {
      const body = await read(message);
      if (!body) {
        answer.writeHead(413, { connection: "close" }).end();
        return;
      }
      const headers = new Headers();
      for (const [name, values] of Object.entries(message.headersDistinct)) {
        for (const value of values ?? []) headers.append(name, value);
      }
      const { method = "GET" } = message;
      // Joined as text: a path like //other.example would replace the origin in new URL.
      const request = new Request(origin(message) + (message.url ?? "/"), {
        method,
        headers,
        body: ["GET", "HEAD"].includes(method) ? undefined : body,
      });
      const response = await serve(request, host);
      const cookies = response.headers.getSetCookie();
      answer.writeHead(response.status, {
        ...Object.fromEntries(response.headers),
        ...(cookies.length ? { "set-cookie": cookies } : {}),
      });
      if (!response.body || method === "HEAD") answer.end();
      else await pipeline(Readable.fromWeb(response.body as any), answer);
    } catch (error) {
      console.error("request failed", error);
      if (!answer.headersSent) answer.writeHead(500);
      answer.end();
    }
  };
}

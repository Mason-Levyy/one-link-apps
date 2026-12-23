/** Serves the kit from a real Node server, with the storage it is given. */

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { listener } from "../../hosts/node/listener";
import { type Parts, hostFrom } from "../../sdk/host";
import { type Harness, testSettings } from "./harness";

export async function onNode(
  VISITOR: string,
  storage: Pick<Parts, "keys" | "box" | "count">,
): Promise<Harness> {
  // The tests replace fetch with a stand-in for Google.
  const realFetch = fetch;
  const host = hostFrom({
    settings: testSettings,
    keeper: "the test",
    visitor: (request) => request.headers.get(VISITOR),
    ...storage,
  });
  const server = createServer(listener(host, () => "https://app.test"));
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  server.unref();
  const { port } = server.address() as AddressInfo;

  return {
    settings: testSettings,
    VISITOR,
    async send(request) {
      const { pathname, search } = new URL(request.url);
      const { method, headers } = request;
      const body = request.body ? await request.arrayBuffer() : undefined;
      const url = `http://127.0.0.1:${port}${pathname}${search}`;
      return realFetch(url, { method, headers, body, redirect: "manual" });
    },
    personOf: host.person,
    stored: (person, key) => storage.box(`person:${person}`).get(key),
  };
}

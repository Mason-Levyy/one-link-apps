/** Calls a tool the way Claude does, over HTTP. */

type Send = (request: Request) => Promise<Response>;

export async function rpc(send: Send, method: string, params: object, headers = {}): Promise<any> {
  const response = await send(
    new Request("https://app.test/mcp", {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const text = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);
  const data = text.startsWith("{") ? text : text.match(/^data: (\{.*)$/m)?.[1];
  return JSON.parse(data ?? "null").result;
}

/** The tool's JSON, or { error } with the text Claude would read. */
export async function callTool(send: Send, name: string, args = {}, headers = {}): Promise<any> {
  const result = await rpc(send, "tools/call", { name, arguments: args }, headers);
  const { text } = result.content[0];
  return result.isError ? { error: text } : JSON.parse(text);
}

import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { LearnerCoach } from "../runtime/learner-coach.js";
import { McpTurnTracker } from "../runtime/mcp-turn-budget.js";
import type { StudioSession } from "../runtime/studio-session.js";
import { createStudioServer, type StudioServerOptions } from "../runtime/studio-tools.js";

const host = "127.0.0.1";
const bodyLimit = 256 * 1024;

function reject(response: ServerResponse, status: number, message: string) {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", Connection: "close" }).end(message);
}

async function readJson(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > bodyLimit) return undefined;
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

export async function listenStudioOperator(
  studio: StudioSession,
  token: string,
  port: number,
  learner?: LearnerCoach,
  options: StudioServerOptions = {},
) {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error("Studio operator requires a 32–128 character base64url token.");
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Studio operator port is invalid.");

  const credential = Buffer.from("Bearer " + token);
  const tracker = options.tracker ?? new McpTurnTracker();
  const serverOpts: StudioServerOptions = { slim: Boolean(options.slim), tracker };
  let requests = 0;
  // Reuse warm pre-built McpServer instances sharing the single turn-scoped tracker.
  const serverPool: Array<ReturnType<typeof createStudioServer>> = [];
  const acquireServer = () => serverPool.pop() ?? createStudioServer(studio, learner, serverOpts);
  const releaseServer = (srv: ReturnType<typeof createStudioServer>) => {
    if (serverPool.length < 4) serverPool.push(srv);
  };
  const http = createServer({ requestTimeout: 30_000, headersTimeout: 15_000, keepAliveTimeout: 60_000 }, async (request, response) => {
    const address = http.address();
    if (!address || typeof address === "string" || request.headers.host !== host + ":" + address.port || request.headers.origin !== undefined) {
      reject(response, 403, "Expected a native loopback client.");
      return;
    }
    if (request.url !== "/mcp") { reject(response, 404, "Not found."); return; }
    const supplied = Buffer.from(request.headers.authorization ?? "");
    if (supplied.length !== credential.length || !timingSafeEqual(supplied, credential)) {
      reject(response, 401, "Authentication required.");
      return;
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      reject(response, 405, "Use POST.");
      return;
    }
    if (request.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
      reject(response, 415, "Expected JSON.");
      return;
    }
    if (Number(request.headers["content-length"]) > bodyLimit) { reject(response, 413, "Request too large."); return; }
    if (requests >= 8) { reject(response, 503, "Studio operator is busy."); return; }
    requests++;
    try {
      const body = await readJson(request);
      if (body === undefined) { reject(response, 413, "Request too large."); return; }
      if (!body || typeof body !== "object" || Array.isArray(body)) { reject(response, 400, "Expected one MCP message."); return; }
      const method = (body as { method?: unknown }).method;
      if (method === "tools/list") {
        let toolsListBytes = 0;
        const countChunk = (chunk: unknown) => {
          if (typeof chunk === "string") toolsListBytes += Buffer.byteLength(chunk, "utf8");
          else if (Buffer.isBuffer(chunk) || chunk instanceof Uint8Array) toolsListBytes += chunk.byteLength;
        };
        const origWrite = response.write;
        const origEnd = response.end;
        response.write = function (this: ServerResponse, ...args: unknown[]) {
          countChunk(args[0]);
          return (origWrite as (...a: unknown[]) => boolean).apply(this, args);
        } as typeof response.write;
        response.end = function (this: ServerResponse, ...args: unknown[]) {
          countChunk(args[0]);
          if (toolsListBytes > 0) tracker.recordToolsListBytes(toolsListBytes);
          return (origEnd as (...a: unknown[]) => ServerResponse).apply(this, args);
        } as typeof response.end;
      }
      const server = acquireServer();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      const accept = request.headers.accept ?? "";
      if (!accept.includes("application/json") || !accept.includes("text/event-stream")) {
        request.headers.accept = "application/json, text/event-stream";
      }
      try {
        await server.connect(transport);
        await transport.handleRequest(request, response, body);
      } finally {
        await server.close();
        releaseServer(server);
      }
    } catch (error) {
      if (!response.headersSent && !response.destroyed) reject(response, error instanceof SyntaxError ? 400 : 500, "Unable to handle MCP request.");
      else response.destroy();
    } finally {
      requests--;
    }
  });

  await new Promise<void>((resolve, rejectStart) => {
    http.once("error", rejectStart);
    http.listen(port, host, () => {
      http.removeListener("error", rejectStart);
      resolve();
    });
  });
  const address = http.address();
  if (!address || typeof address === "string") throw new Error("Studio operator could not determine its loopback address.");
  return {
    url: `http://${host}:${address.port}/mcp`,
    tracker,
    close: () => new Promise<void>((resolve, rejectClose) => {
      http.close(error => error ? rejectClose(error) : resolve());
      http.closeAllConnections();
    }),
  };
}

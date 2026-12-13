import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";
import { axisSchema, resultSchema, sceneSpecSchema, sceneViewSchema, sectionSchema, type SceneSpec } from "../shared/contracts.js";
import { rectangleInertia } from "../shared/engineering.js";

export const lessonTools = {
  discover: "List the supported scene and engineering operations.",
  compute: "Compute area and second moments of a rectangular section in SI units.",
  compose: "Propose a complete rectangular section scene with a camera and teaching focus.",
};

export function createLessonServer() {
  const server = new McpServer({ name: "axiom-lesson", version: "0.1.0" });
  server.registerTool("discover", {
    description: lessonTools.discover,
    inputSchema: z.strictObject({}),
  }, () => ({
    content: [{ type: "text", text: JSON.stringify({ units: "SI", operations: lessonTools }) }],
  }));

  server.registerTool("compute", {
    description: lessonTools.compute,
    inputSchema: z.strictObject({ section: sectionSchema, axis: axisSchema }),
    outputSchema: resultSchema,
  }, ({ section, axis }) => ({
    content: [],
    structuredContent: rectangleInertia(section, axis),
  }));

  server.registerTool("compose", {
    description: lessonTools.compose,
    inputSchema: z.strictObject({ scene: sceneSpecSchema, revision: z.number().int().positive() }),
    outputSchema: sceneViewSchema,
  }, ({ scene, revision }) => ({
    content: [],
    structuredContent: { ...scene, revision, result: rectangleInertia(scene.section, scene.axis) },
  }));
  return server;
}

export async function connectLessonTools() {
  const server = createLessonServer();
  const client = new Client({ name: "axiom-director", version: "0.1.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    async compose(scene: SceneSpec, revision: number, signal?: AbortSignal) {
      const result = await client.callTool({ name: "compose", arguments: { scene, revision } }, undefined, { signal, timeout: 1000 });
      return sceneViewSchema.parse(result.structuredContent);
    },
    async close() {
      await client.close();
      await server.close();
    },
  };
}

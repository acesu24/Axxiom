import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { sessionViewSchema } from "../shared/contracts.js";
import { rectangleInertia } from "../shared/engineering.js";

const checkpointSchema = z.strictObject({
  version: z.literal(1),
  view: sessionViewSchema,
  recent: z.array(z.strictObject({ student: z.string().max(2000), tutor: z.string().max(1400) })).max(6),
});
export type Checkpoint = z.infer<typeof checkpointSchema>;

export class CheckpointStore {
  private tail: Promise<void> = Promise.resolve();
  constructor(private readonly file: string) {}

  async read(): Promise<Checkpoint | undefined> {
    let data: string;
    try {
      data = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }

    const saved = checkpointSchema.parse(JSON.parse(data));
    const scene = saved.view.scene;
    if (scene) scene.result = rectangleInertia(scene.section, scene.axis);
    return saved;
  }

  write(checkpoint: Checkpoint): Promise<void> {
    const data = JSON.stringify(checkpoint);
    const next = this.tail.catch(() => undefined).then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      const staging = this.file + ".tmp";
      await writeFile(staging, data, { encoding: "utf8", mode: 0o600 });
      await rename(staging, this.file);
    });
    this.tail = next;
    return next;
  }

  flush() {
    return this.tail;
  }
}

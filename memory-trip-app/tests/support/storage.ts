import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { LocalStorage } from "@/lib/storage/local";

/** A real storage in a temp folder that can be told to fail, like a storage service that is down. */
export class TestStorage extends LocalStorage {
  /** Says for which keys putting, getting or deleting fails. */
  failing: (action: "put" | "get" | "delete", key: string) => boolean = () => false;

  constructor(private readonly dir: string) {
    super(dir);
  }

  private check(action: "put" | "get" | "delete", key: string) {
    if (this.failing(action, key)) throw new Error("storage is down");
  }

  async put(key: string, data: Buffer) {
    this.check("put", key);
    return super.put(key, data);
  }

  async get(key: string) {
    this.check("get", key);
    return super.get(key);
  }

  async delete(key: string) {
    this.check("delete", key);
    return super.delete(key);
  }

  /** The keys of all files that really exist, sorted. */
  async files(): Promise<string[]> {
    const entries = await readdir(this.dir, { recursive: true, withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(this.dir.length + 1))
      .sort();
  }
}

import { describe, expect, it, vi } from "vitest";
import { locateHistory, prependHistory } from "./chat-location";

const rows = (...ids: string[]) => ids.map((id) => ({ id }));

describe("conversation locations", () => {
  it("finds old media across pages, accounts for pending rows and keeps live arrivals", async () => {
    const read = vi.fn(async (id?: string) => id === "5" ? rows("3", "4") : rows("1", "2"));
    const initial = [{ id: "local", pending: true }, ...rows("5", "6")];
    const page = await locateHistory(initial, "2", read, new AbortController().signal, 2);
    expect(read.mock.calls).toEqual([["5"], ["3"]]);
    expect(prependHistory(page!, rows("4", "5", "6", "7"))).toEqual(rows("1", "2", "3", "4", "5", "6", "7"));
  });
  it("does not fetch an already mounted quote", async () => {
    const read = vi.fn(async () => []);
    expect(await locateHistory(rows("1"), "1", read, new AbortController().signal, 2)).toEqual([]);
    expect(read).not.toHaveBeenCalled();
  });
  it("stops at a repeated cursor and handles a missing message", async () => {
    const read = vi.fn(async () => rows("3", "4"));
    expect(await locateHistory(rows("5"), "1", read, new AbortController().signal, 2)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(2);
    expect(await locateHistory([], "1", async () => rows("2"), new AbortController().signal, 2)).toBeUndefined();
  });
  it("ignores an in-flight reply after leaving the conversation", async () => {
    const abort = new AbortController();
    const page = await locateHistory(rows("5"), "3", async () => {
      abort.abort();
      return rows("3", "4");
    }, abort.signal, 2);
    expect(page).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { uuid } from "@/lib/server/contracts";

describe("uuid contract", () => {
  it("accepts ids that are not RFC 9562 versions, such as bot accounts", () => {
    // Bots are md5('katsodi-bot:' || name)::uuid: any hex, any version digit.
    expect(uuid.safeParse("5d41402a-bc4b-fa76-1971-9d911017c592").success).toBe(true);
    expect(uuid.safeParse("00000000-0000-0000-0000-000000000001").success).toBe(true);
  });
  it("still refuses anything that is not a uuid", () => {
    for (const bad of ["", "abc", "5d41402a-bc4b-fa76-1971-9d911017c59", "5d41402a bc4b fa76 1971 9d911017c592"])
      expect(uuid.safeParse(bad).success).toBe(false);
  });
});

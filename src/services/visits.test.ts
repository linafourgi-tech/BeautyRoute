import { expect, it, vi } from "vitest";
import { getClientVisitHistory } from "./visits";

const from = vi.hoisted(() => vi.fn());
vi.mock("../lib/supabase", () => ({ supabase: { from } }));

it("orders one client's visits by date, then creation time, then stable ID", async () => {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    data: [],
    error: null,
  };
  from.mockReturnValue(query);
  await getClientVisitHistory("c1");
  expect(from).toHaveBeenCalledWith("visits");
  expect(query.eq).toHaveBeenCalledWith("client_id", "c1");
  expect(query.order.mock.calls).toEqual([
    ["visit_date", { ascending: false }],
    ["created_at", { ascending: false }],
    ["id", { ascending: false }],
  ]);
});

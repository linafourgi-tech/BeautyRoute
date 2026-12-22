import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const useSessionMock = vi.fn();
const useWorkspaceContextMock = vi.fn();
const useCurrentWorkspaceMock = vi.fn();
const useSubscriptionMock = vi.fn();
const getPassportClientsMock = vi.fn();
const getAppointmentsByClientMock = vi.fn();
const getClientVisitHistoryMock = vi.fn();
const createVisitLogMock = vi.fn();
const updateClientMock = vi.fn();
const updateVisitLogMock = vi.fn();
const getFilesForEntityMock = vi.fn();
const createFileMock = vi.fn();
const generateClientSummaryMock = vi.fn();
const generateNextVisitRecommendationMock = vi.fn();
const generateAftercareInstructionsMock = vi.fn();

vi.mock("../hooks/useSession", () => ({ useSession: () => useSessionMock() }));
vi.mock("../contexts/useWorkspaceContext", () => ({ useWorkspaceContext: () => useWorkspaceContextMock() }));
vi.mock("../hooks/useCurrentWorkspace", () => ({ useCurrentWorkspace: () => useCurrentWorkspaceMock() }));
vi.mock("../hooks/useSubscription", () => ({ useSubscription: () => useSubscriptionMock() }));
vi.mock("../services/clients", () => ({ getPassportClients: (...a) => getPassportClientsMock(...a), updateClient: (...a) => updateClientMock(...a) }));
vi.mock("../services/appointments", () => ({ getAppointmentsByClient: (...a) => getAppointmentsByClientMock(...a) }));
vi.mock("../services/visits", () => ({
  getClientVisitHistory: (...a) => getClientVisitHistoryMock(...a),
  createVisitLog: (...a) => createVisitLogMock(...a),
  updateVisitLog: (...a) => updateVisitLogMock(...a),
}));
vi.mock("../services/files", () => ({
  getFilesForEntity: (...a) => getFilesForEntityMock(...a),
  createFile: (...a) => createFileMock(...a),
}));
// This is the boundary under test for "AI actions use src/services/ai.ts
// only" -- mocking the whole module and asserting these specific exports
// are called (never supabase.functions.invoke or fetch) proves the
// component only ever goes through this service layer.
vi.mock("../services/ai", async () => {
  const actual = await vi.importActual("../services/ai");
  return {
    ...actual,
    generateClientSummary: (...a) => generateClientSummaryMock(...a),
    generateNextVisitRecommendation: (...a) => generateNextVisitRecommendationMock(...a),
    generateAftercareInstructions: (...a) => generateAftercareInstructionsMock(...a),
  };
});

import BeautyPassport from "./BeautyPassport";

const CLIENTS = [
  { id: "c1", full_name: "Amira Al-Fahad", phone: "+966500000001", email: "amira@example.com", tier: "Gold", allergies: [], internal_notes: "", created_at: "2026-01-01T00:00:00.000Z", last_visit_at: null },
];

// Design migration (full-product-design-migration): the visit-log form now
// uses the shared Input/Select components, which give every field a real
// <label htmlFor> association -- getByLabelText works directly. Still
// scoped to the visit-log <form> specifically: the passport cover's
// "Notes" InfoCard (client.internal_notes) uses the word "Notes" too, and
// is always rendered behind the form while it's open.
function fieldInput(labelText) {
  const form = document.querySelector("form");
  return within(form).getByLabelText(labelText);
}

function renderPassport(initialEntry = "/passport?client=c1") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <BeautyPassport />
    </MemoryRouter>
  );
}

describe("BeautyPassport page", () => {
  let fetchSpy;

  beforeEach(() => {
    useSessionMock.mockReset();
    useWorkspaceContextMock.mockReset();
    useCurrentWorkspaceMock.mockReset();
    useSubscriptionMock.mockReset();
    getPassportClientsMock.mockReset();
    getAppointmentsByClientMock.mockReset();
    getClientVisitHistoryMock.mockReset();
    createVisitLogMock.mockReset();
    updateClientMock.mockReset();
    updateVisitLogMock.mockReset();
    getFilesForEntityMock.mockReset();
    createFileMock.mockReset();
    generateClientSummaryMock.mockReset();
    generateNextVisitRecommendationMock.mockReset();
    generateAftercareInstructionsMock.mockReset();

    useSessionMock.mockReturnValue({ user: { id: "u1" }, profile: { full_name: "Sara" }, loading: false });
    useWorkspaceContextMock.mockReturnValue({ workspaces: [], workspace: null, workspaceId: "ws-1", selectWorkspace: vi.fn(), loading: false, error: null });
    useCurrentWorkspaceMock.mockReturnValue({ workspaceId: "ws-1", loading: false });
    useSubscriptionMock.mockReturnValue({ subscription: { plan_tier: "Pro", subscription_status: "active" } });
    getPassportClientsMock.mockResolvedValue(CLIENTS);
    getAppointmentsByClientMock.mockResolvedValue([]);
    getClientVisitHistoryMock.mockResolvedValue([]);
    getFilesForEntityMock.mockResolvedValue([]);

    // Guards every test against an accidental direct network call from any
    // untested code path (e.g. a component reaching for fetch/Anthropic/
    // Mapbox directly instead of the mocked service layer above).
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      throw new Error("BeautyPassport must never make a real network request -- only mocked service functions");
    });
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it("selects the client from the URL and renders their passport", async () => {
    renderPassport();
    expect(await screen.findByRole("heading", { name: "Amira Al-Fahad" })).toBeInTheDocument();
    // Client also appears in the sidebar client-list entry -- two matches is
    // expected, not a bug (see the heading-scoped query above).
    expect(screen.getAllByText("Amira Al-Fahad")).toHaveLength(2);
  });

  it("shows the latest recorded visit in the sidebar without an appointment timestamp", async () => {
    getPassportClientsMock.mockResolvedValue([
      { ...CLIENTS[0], visits: [{ visit_date: "2026-12-21" }] },
      { ...CLIENTS[0], id: "c2", full_name: "Client without visits", visits: [] },
    ]);
    renderPassport();
    expect(await screen.findByRole("button", { name: /Amira Al-Fahad.*Last visit 21 December 2026/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Client without visits.*No visits yet/ })).toBeInTheDocument();
  });

  it("shows the booked client's note and all allergies on opening", async () => {
    getPassportClientsMock.mockResolvedValue([...CLIENTS, {
      ...CLIENTS[0], id: "c2", allergies: ["PPD", "Latex"],
    }]);
    getClientVisitHistoryMock.mockResolvedValue([
      { id: "v2", visit_date: "2026-08-01", summary_notes: "Use a cool gloss" },
    ]);
    renderPassport("/passport?client=c2");
    const glance = within(await screen.findByRole("region", { name: "At a glance" }));
    expect(await glance.findByText("Use a cool gloss")).toBeInTheDocument();
    expect(glance.getByText("PPD, Latex")).toBeInTheDocument();
    expect(getClientVisitHistoryMock).toHaveBeenCalledWith("c2");
  });

  it("dates the last non-empty formula without borrowing an older note", async () => {
    getClientVisitHistoryMock.mockResolvedValue([
      { id: "v3", visit_date: "2026-08-01", formula_data: { mix: " " }, summary_notes: " " },
      { id: "v2", visit_date: "2026-07-20", formula_data: { mix: "7A" }, summary_notes: "Older note" },
      { id: "v1", visit_date: "2026-06-20", formula_data: { mix: "6B" } },
    ]);
    renderPassport();
    const glance = within(await screen.findByRole("region", { name: "At a glance" }));
    expect(await glance.findByText("7A")).toHaveTextContent("20 July 2026");
    expect(glance.getByText("No note recorded for the latest visit")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /20 July 2026/ })).toBeInTheDocument();
    expect(glance.queryByText("Older note")).not.toBeInTheDocument();
  });

  it("skips non-string formulas and uses the last valid mix and its own date", async () => {
    getClientVisitHistoryMock.mockResolvedValue([
      { id: "v4", visit_date: "2026-08-03", formula_data: { mix: { shade: "7" } }, summary_notes: "Latest note" },
      { id: "v3", visit_date: "2026-08-02", formula_data: { mix: 123 } },
      { id: "v2", visit_date: "2026-08-01", formula_data: { mix: ["Invalid mix"] } },
      { id: "v1", visit_date: "2026-07-20", formula_data: { mix: " 7A " } },
    ]);
    renderPassport();
    const glance = within(await screen.findByRole("region", { name: "At a glance" }));
    expect(await glance.findByText("7A")).toHaveTextContent("20 July 2026");
    expect(glance.getByText("Latest note")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /3 August 2026/ }));
    expect(glance.getByText("7A")).toBeInTheDocument();
  });

  it("shows visits while appointments are pending and after they fail", async () => {
    let failAppointments;
    getAppointmentsByClientMock.mockReturnValue(new Promise((_, reject) => { failAppointments = reject; }));
    getClientVisitHistoryMock.mockResolvedValue([
      { id: "v1", visit_date: "2026-07-20", formula_data: { mix: "7A" }, summary_notes: "Cool gloss" },
    ]);
    renderPassport();
    const glance = within(await screen.findByRole("region", { name: "At a glance" }));
    expect(await glance.findByText("Cool gloss")).toBeInTheDocument();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(glance.queryByRole("status")).not.toBeInTheDocument();
    failAppointments(new Error("Appointments unavailable"));
    expect(await screen.findByText("Appointments unavailable")).toBeInTheDocument();
    expect(screen.queryByText("No appointments booked yet.")).not.toBeInTheDocument();
    expect(glance.queryByRole("alert")).not.toBeInTheDocument();
    expect(glance.getByText("Cool gloss")).toBeInTheDocument();
    expect(glance.getByText("7A")).toHaveTextContent("20 July 2026");
    expect(screen.getByRole("button", { name: /20 July 2026/ })).toBeInTheDocument();
  });

  it("hides previous history on client switches and distinguishes loading, failure and empty history", async () => {
    const user = userEvent.setup();
    getPassportClientsMock.mockResolvedValue([...CLIENTS,
      { ...CLIENTS[0], id: "c2", full_name: "Maya" },
      { ...CLIENTS[0], id: "c3", full_name: "Noor" },
    ]);
    let fail;
    getClientVisitHistoryMock
      .mockResolvedValueOnce([{ id: "v1", visit_date: "2026-07-20", summary_notes: "Private note", formula_data: { mix: "7A" } }])
      .mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    renderPassport();
    await screen.findByText("Private note");
    await user.click(screen.getByText("Maya"));
    const glance = within(screen.getByRole("region", { name: "At a glance" }));
    expect(glance.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByText("No appointments booked yet.")).toBeInTheDocument();
    expect(screen.getAllByText("Loading…")).toHaveLength(2);
    expect(screen.queryByText(/Private note|7A|20 July 2026|No formula recorded/)).not.toBeInTheDocument();
    fail(new Error("History unavailable"));
    expect(await glance.findByRole("alert")).toHaveTextContent("History unavailable");
    expect(screen.getAllByText("History unavailable")).toHaveLength(2);
    expect(screen.getByText("No appointments booked yet.")).toBeInTheDocument();
    expect(screen.queryByText(/Private note|7A|No formula recorded|No visits logged|No note recorded/)).not.toBeInTheDocument();
    await user.click(screen.getByText("Noor"));
    expect(await glance.findByText("No formula recorded")).toBeInTheDocument();
    expect(glance.getByText("No visits recorded")).toBeInTheDocument();
    expect(glance.queryByText("No note recorded for the latest visit")).not.toBeInTheDocument();
    expect(glance.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps client B visible when client A's history resolves late", async () => {
    const user = userEvent.setup();
    getPassportClientsMock.mockResolvedValue([...CLIENTS, { ...CLIENTS[0], id: "c2", full_name: "Client B" }]);
    let resolveA;
    const pendingA = new Promise((resolve) => { resolveA = resolve; });
    getClientVisitHistoryMock.mockImplementation((id) => id === "c1" ? pendingA : [
      { id: "b", visit_date: "2026-08-02", summary_notes: "Note B", formula_data: { mix: "Mix B" } },
    ]);
    renderPassport();
    await waitFor(() => expect(getClientVisitHistoryMock).toHaveBeenCalledWith("c1"));
    await user.click(screen.getByText("Client B"));
    await screen.findByText("Note B");

    await act(async () => {
      resolveA([{ id: "a", visit_date: "2026-08-01", summary_notes: "Note A", formula_data: { mix: "Mix A" } }]);
      await pendingA;
    });
    expect(screen.getByText("Note B")).toBeInTheDocument();
    expect(screen.getByText("Mix B")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /2 August 2026/ })).toBeInTheDocument();
    expect(screen.queryByText(/Note A|Mix A|^1 August 2026$/)).not.toBeInTheDocument();
  });

  it("renders the visit timeline once visits load, with services/duration/notes", async () => {
    getClientVisitHistoryMock.mockResolvedValue([
      {
        id: "v1",
        visit_date: "2026-07-20",
        summary_notes: "Loves a warm gloss.",
        products_used: ["Olaplex No.3"],
        formula_data: { mix: "7.3 + 20vol", recommendation: "Gloss refresh in 6 weeks" },
        staff_id: "u1",
        appointments: { id: "a1", start_time: "2026-07-20T10:00:00.000Z", end_time: "2026-07-20T10:45:00.000Z", appointment_services: [{ services: { name: "Haircut" } }] },
      },
    ]);
    const user = userEvent.setup();
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });

    await user.click(await screen.findByRole("button", { name: /20 July 2026/ }));

    expect(screen.getAllByText("Loves a warm gloss.")).toHaveLength(2);
    expect(screen.getAllByText("7.3 + 20vol")).toHaveLength(2);
    expect(screen.getByText("Gloss refresh in 6 weeks")).toBeInTheDocument();
    expect(screen.getByText("Olaplex No.3")).toBeInTheDocument();
    // Duration renders inline as part of the collapsed summary line (e.g.
    // "Haircut · 45 min"), not as its own isolated text node -- restrict the
    // custom matcher to leaf elements so it doesn't also match every
    // ancestor whose concatenated textContent happens to include it too.
    expect(screen.getByText((_, node) => node?.children.length === 0 && Boolean(node.textContent?.includes("45 min")))).toBeInTheDocument();
  });

  it("shows a placeholder when there are no visits logged yet", async () => {
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });
    expect(await screen.findByText("No visits logged yet — log the first one above.")).toBeInTheDocument();
  });

  it("logs a new visit and refreshes the sidebar visit date", async () => {
    getPassportClientsMock.mockResolvedValueOnce(CLIENTS).mockResolvedValueOnce([
      { ...CLIENTS[0], visits: [{ visit_date: "2026-12-21" }] },
    ]);
    createVisitLogMock.mockResolvedValue({ id: "v-new" });
    const user = userEvent.setup();
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });

    await user.click(screen.getByRole("button", { name: /Log a visit/ }));
    await user.type(fieldInput(/Notes/), "First visit, great chat.");
    await user.clear(fieldInput(/Visit date/));
    await user.type(fieldInput(/Visit date/), "2026-12-21");
    await user.click(screen.getByRole("button", { name: "Log visit" }));

    await waitFor(() => expect(createVisitLogMock).toHaveBeenCalledWith(
      expect.objectContaining({ workspace_id: "ws-1", client_id: "c1", staff_id: "u1", summary_notes: "First visit, great chat.", visit_date: "2026-12-21" })
    ));
    expect(await screen.findByRole("button", { name: /Amira Al-Fahad.*Last visit 21 December 2026/ })).toBeInTheDocument();
    expect(getPassportClientsMock.mock.calls).toEqual([["ws-1"], ["ws-1"]]);
  });

  it("saves explicitly entered allergies to the client without saving or discarding visit notes", async () => {
    const user = userEvent.setup();
    updateClientMock.mockResolvedValue({ allergies: ["PPD", "Latex"] });
    renderPassport();
    await user.click(await screen.findByRole("button", { name: /Log a visit/ }));
    await user.type(fieldInput(/Notes/), "Reaction reported during visit.");
    await user.type(fieldInput("Allergies"), "PPD, Latex");
    expect(screen.getByRole("button", { name: "Log visit" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Save allergies" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Log visit" })).toBeEnabled());
    expect(updateClientMock).toHaveBeenCalledWith("c1", { allergies: ["PPD", "Latex"] });
    expect(createVisitLogMock).not.toHaveBeenCalled();
    expect(fieldInput(/Notes/)).toHaveValue("Reaction reported during visit.");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    const glance = within(screen.getByRole("region", { name: "At a glance" }));
    expect(glance.getByText("PPD, Latex")).toBeInTheDocument();
  });

  it("keeps the allergy entry available to retry when saving fails", async () => {
    const user = userEvent.setup();
    updateClientMock.mockRejectedValue(new Error("offline"));
    renderPassport();
    await user.click(await screen.findByRole("button", { name: /Log a visit/ }));
    await user.type(fieldInput("Allergies"), "PPD");
    await user.click(screen.getByRole("button", { name: "Save allergies" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t save allergies");
    expect(fieldInput("Allergies")).toHaveValue("PPD");
    expect(screen.getByRole("button", { name: "Save allergies" })).toBeEnabled();
    expect(createVisitLogMock).not.toHaveBeenCalled();
  });

  it("requires a visit date before saving a visit log", async () => {
    const user = userEvent.setup();
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });

    await user.click(screen.getByRole("button", { name: /Log a visit/ }));
    await user.clear(fieldInput(/Visit date/));
    await user.click(screen.getByRole("button", { name: "Log visit" }));

    expect(await screen.findByText("Pick a visit date.")).toBeInTheDocument();
    expect(createVisitLogMock).not.toHaveBeenCalled();
  });

  it("attaches before/after photo URLs as separate file records when provided", async () => {
    // Two long URLs typed character-by-character push this past the default
    // 5s timeout under coverage instrumentation overhead -- not a logic
    // issue, just slower per-keystroke re-renders while instrumented.
    createVisitLogMock.mockResolvedValue({ id: "v-new" });
    createFileMock.mockResolvedValue({});
    const user = userEvent.setup();
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });

    await user.click(screen.getByRole("button", { name: /Log a visit/ }));
    await user.type(fieldInput(/Before photo URL/), "https://example.com/before.jpg");
    await user.type(fieldInput(/After photo URL/), "https://example.com/after.jpg");
    await user.click(screen.getByRole("button", { name: "Log visit" }));

    await waitFor(() => expect(createFileMock).toHaveBeenCalledWith(
      expect.objectContaining({ file_url: "https://example.com/before.jpg", file_purpose: "before", entity_id: "v-new" })
    ));
    expect(createFileMock).toHaveBeenCalledWith(
      expect.objectContaining({ file_url: "https://example.com/after.jpg", file_purpose: "after", entity_id: "v-new" })
    );
  }, 15000);

  it("does not attach any file record when no photo URL is provided (missing optional data handled gracefully)", async () => {
    createVisitLogMock.mockResolvedValue({ id: "v-new" });
    const user = userEvent.setup();
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });

    await user.click(screen.getByRole("button", { name: /Log a visit/ }));
    await user.click(screen.getByRole("button", { name: "Log visit" }));

    await waitFor(() => expect(createVisitLogMock).toHaveBeenCalled());
    expect(createFileMock).not.toHaveBeenCalled();
  });

  it("shows the AI summary/next-visit buttons only when the plan includes the ai feature", async () => {
    useSubscriptionMock.mockReturnValue({ subscription: { plan_tier: "Starter", subscription_status: "active" } });
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });
    expect(screen.queryByRole("button", { name: /Generate summary/ })).not.toBeInTheDocument();
  });

  it("generates an AI client summary via services/ai.ts, showing loading then the result", async () => {
    let resolveSummary;
    generateClientSummaryMock.mockReturnValue(new Promise((resolve) => { resolveSummary = resolve; }));
    const user = userEvent.setup();
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });

    await user.click(screen.getByRole("button", { name: /Generate summary/ }));
    expect(await screen.findByText("Generating…")).toBeInTheDocument();

    resolveSummary({ text: "Amira prefers warm tones and gloss treatments." });
    expect(await screen.findByText("Amira prefers warm tones and gloss treatments.")).toBeInTheDocument();
    expect(generateClientSummaryMock).toHaveBeenCalledWith("ws-1", "c1");
  });

  it("shows an AI error state distinctly from a successful result", async () => {
    generateNextVisitRecommendationMock.mockRejectedValue(new Error("Something went wrong. Please try again."));
    const user = userEvent.setup();
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });

    await user.click(screen.getByRole("button", { name: /Suggest next visit/ }));
    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
  });

  it("never calls fetch/Anthropic/Mapbox directly -- every AI action goes through the mocked services/ai.ts boundary", async () => {
    generateClientSummaryMock.mockResolvedValue({ text: "ok" });
    const user = userEvent.setup();
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });
    await user.click(screen.getByRole("button", { name: /Generate summary/ }));
    await screen.findByText("ok");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("REGRESSION (Phase 13 Step 4): before/after photos still render at the same src, with the new width/height/loading attributes added for CLS/lazy-load", async () => {
    getClientVisitHistoryMock.mockResolvedValue([
      { id: "v1", visit_date: "2026-01-15", summary_notes: "Great cut", formula_data: {}, products_used: [], appointments: null },
    ]);
    getFilesForEntityMock.mockResolvedValue([
      { id: "f1", file_purpose: "before", file_url: "https://example.com/before.jpg" },
      { id: "f2", file_purpose: "after", file_url: "https://example.com/after.jpg" },
    ]);
    const user = userEvent.setup();
    renderPassport();
    await screen.findByRole("heading", { name: "Amira Al-Fahad" });

    await user.click(await screen.findByText("15 January 2026"));

    const beforeImg = await screen.findByAltText("Before");
    const afterImg = await screen.findByAltText("After");

    // Unchanged: same URLs, same visual size (CSS class untouched).
    expect(beforeImg).toHaveAttribute("src", "https://example.com/before.jpg");
    expect(afterImg).toHaveAttribute("src", "https://example.com/after.jpg");
    expect(beforeImg.className).toContain("h-24 w-24");

    // New: explicit dimensions (matching the CSS size exactly, so layout is
    // unaffected) and lazy loading.
    expect(beforeImg).toHaveAttribute("width", "96");
    expect(beforeImg).toHaveAttribute("height", "96");
    expect(beforeImg).toHaveAttribute("loading", "lazy");
    expect(afterImg).toHaveAttribute("width", "96");
    expect(afterImg).toHaveAttribute("height", "96");
    expect(afterImg).toHaveAttribute("loading", "lazy");
  });
});

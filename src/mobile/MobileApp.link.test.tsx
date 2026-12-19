import { useEffect, useState } from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { MobileApp } from "./MobileApp";
import { submissionLinkCode } from "../channels/submissionLink";
import type { Experience, Session } from "../api";
import type { JourneyHost } from "../channels/journeyHost";
const api = vi.hoisted(() => {
  class MockApiError extends Error {
    constructor(message: string, public code?: string) {
      super(message);
      this.name = "ApiError";
    }
  }
  return {
    ApiError: MockApiError,
    endSession: vi.fn(async () => undefined),
    workspaceMounted: vi.fn(),
    workspaceUnmounted: vi.fn(),
    request: vi.fn(async () => ({
      submissions: [],
      events: [],
      assets: [],
      customer: { code: "customer" },
      balances: [],
      entries: [],
      statuses: [],
      total: 0,
      items: [],
    })),
  };
});
vi.mock("../api", async original => ({
  ...(await original<typeof import("../api")>()),
  API: "/nodics/eWaste/v0",
  ApiError: api.ApiError,
  request: api.request,
  statusLabel: (s: string) => s,
  endSession: api.endSession,
  isCustomerIdentityError: (cause: unknown) =>
    cause instanceof api.ApiError &&
    [
      "ERR_AUTH_00001",
      "ERR_WASTE_CUSTOMER_REQUIRED",
      "ERR_MEDIA_CUSTOMER_REQUIRED",
    ].includes(cause.code || ""),
}));
vi.mock("../cms", () => ({ usePublishedPage: () => ({ page: null }), contentText: () => "", publicMedia: (value: string) => value }));
vi.mock("./MobileCentres", () => ({ MobileCentres: () => null }));
vi.mock("../features/waste/CustomerWasteWorkspace", () => ({
  CustomerWasteWorkspace: ({
    initialSelection,
    onNavigate,
    onContinue,
  }: {
    initialSelection?: { code: string };
    onNavigate: () => void;
    onContinue: (code: string) => void;
  }) => {
    useEffect(() => {
      api.workspaceMounted();
      return () => { api.workspaceUnmounted(); };
    }, []);
    return (
      <div>
        {initialSelection && `Requested item: ${initialSelection.code}`}
        <button onClick={onNavigate}>Back to submissions</button>
        <button onClick={() => onContinue("SAVED_DRAFT")}>Continue saved draft</button>
      </div>
    );
  },
}));
vi.mock("./MobileSubmissionJourney", () => ({
  MobileSubmissionJourney: ({
    code,
    onExit,
  }: {
    code: string;
    onExit: () => void;
  }) => (
    <div>
      {code ? `Requested item: ${code}` : "New item journey"}
      <button onClick={onExit}>Back to submissions</button>
    </div>
  ),
}));
vi.mock("../CustomerAuthentication", () => ({
  CustomerAuthentication: ({ onLogin }: { onLogin: (s: Session) => void }) => (
    <button onClick={() => onLogin({ loginId: "customer", token: "token" })}>
      Sign in for this item
    </button>
  ),
}));
afterEach(() => { cleanup(); history.replaceState({}, "", "/"); sessionStorage.clear(); api.request.mockClear(); api.endSession.mockClear(); api.workspaceMounted.mockClear(); api.workspaceUnmounted.mockClear(); });
const experience = { presentation: { sampleMode: true } } as Experience,
  host: JourneyHost = {
    kind: "telegram",
    permission: async () => "unknown",
    capture: async () => {
      throw Error("Unused fixture capture");
    },
    openMap: () => {},
  };
it("opens the notification target instead of selecting another saved draft", async () => {
  const user = userEvent.setup();
  render(
    <MobileApp
      session={{ loginId: "customer", token: "token" }}
      experience={experience}
      host={host}
      onLogin={() => {}}
      onLogout={() => {}}
      initialSubmissionCode="WST_REVIEWED"
    />,
  );
  expect(screen.getByText("Requested item: WST_REVIEWED")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Back to submissions" }));
  expect(
    screen.queryByText("Requested item: WST_REVIEWED"),
  ).not.toBeInTheDocument();
});

it("opens an inbox target inside the mounted native shell without signing in again", async () => {
  history.replaceState({}, "", "/telegram?account=wallet&tgWebAppStartParam=launch");
  const previous = api.request.getMockImplementation();
  const onLogin = vi.fn(), onLogout = vi.fn();
  api.request.mockImplementation(async (...args: unknown[]) => {
    const path = String(args[0]);
    if (path.includes("/customer/communications")) return [{ code: "NOTICE", createdAt: "2026-10-13T07:00:00Z",
      source: { module: "eWaste", type: "wasteSubmission", code: "WST_NOTICE" } }] as never;
    if (path.includes("/account/items/WST_NOTICE")) return { contractVersion: 1, item: {
      code: "WST_NOTICE", resource: "submissions", photo: null, status: { code: "REJECTED" },
      descriptor: { identity: { name: "Reviewed keyboard" }, review: { comment: "Local test reason" } },
    } } as never;
    return previous!();
  });
  try {
    render(<MobileApp session={{ loginId: "customer", token: "token" }} experience={experience}
      host={host} onLogin={onLogin} onLogout={onLogout} />);
    await userEvent.click(screen.getByRole("button", { name: "Updates" }));
    await userEvent.click(await screen.findByRole("link", { name: "View item details" }));
    expect(await screen.findByText("Requested item: WST_NOTICE")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Your updates" })).not.toBeInTheDocument();
    expect(new URL(location.href).searchParams.get("tgWebAppStartParam")).toBe("launch");
    expect(new URL(location.href).searchParams.has("account")).toBe(false);
    expect(onLogin).not.toHaveBeenCalled();
    expect(onLogout).not.toHaveBeenCalled();
    expect(api.endSession).not.toHaveBeenCalled();
    act(() => {
      history.replaceState({}, "", "/telegram?submission=WST_PREVIOUS&tgWebAppStartParam=launch");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByText("Requested item: WST_PREVIOUS")).toBeInTheDocument();
    expect(screen.queryByText("Requested item: WST_NOTICE")).not.toBeInTheDocument();
  } finally {
    api.request.mockImplementation(previous!);
  }
});
it("restores the earlier URL item after actual Back through Account unmounts and remounts the workspace", async () => {
  history.replaceState({}, "", "/telegram?submission=WST_PREVIOUS&tgWebAppStartParam=launch#host");
  const previous = api.request.getMockImplementation();
  const onLogin = vi.fn(), onLogout = vi.fn();
  api.request.mockImplementation(async (...args: unknown[]) => {
    const path = String(args[0]);
    if (path.includes("/customer/communications")) return [{ code: "NOTICE", createdAt: "2026-10-13T07:00:00Z",
      source: { module: "eWaste", type: "wasteSubmission", code: "WST_NOTICE" } }] as never;
    if (path.includes("/account/items/WST_NOTICE")) return { contractVersion: 1, item: {
      code: "WST_NOTICE", resource: "submissions", photo: null, status: { code: "REJECTED" },
      descriptor: { identity: { name: "Reviewed keyboard" }, review: { comment: "Local test reason" } },
    } } as never;
    return previous!();
  });
  const back = async () => {
    await act(async () => {
      const moved = new Promise<void>(resolve => window.addEventListener("popstate", () => resolve(), { once: true }));
      history.back();
      await moved;
    });
    expect(new URL(location.href).searchParams.get("tgWebAppStartParam")).toBe("launch");
    expect(location.hash).toBe("#host");
  };
  try {
    const user = userEvent.setup();
    render(<MobileApp session={{ loginId: "customer", token: "token" }} experience={experience}
      host={host} onLogin={onLogin} onLogout={onLogout} />);
    expect(screen.getByText("Requested item: WST_PREVIOUS")).toBeInTheDocument();
    expect(api.workspaceMounted).toHaveBeenCalledTimes(1);

    await user.click(within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("button", { name: "Account" }));
    expect(new URL(location.href).searchParams.get("account")).toBe("overview");
    expect(api.workspaceUnmounted).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Back to submissions" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Updates" }));
    await user.click(await screen.findByRole("link", { name: "View item details" }));
    expect(await screen.findByText("Requested item: WST_NOTICE")).toBeInTheDocument();
    expect(api.workspaceMounted).toHaveBeenCalledTimes(2);

    await back();
    expect(new URL(location.href).searchParams.get("account")).toBe("overview");
    expect(screen.getByRole("button", { name: "Account", current: "page" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to submissions" })).not.toBeInTheDocument();
    expect(api.workspaceUnmounted).toHaveBeenCalledTimes(2);

    await back();
    expect(new URL(location.href).searchParams.get("submission")).toBe("WST_PREVIOUS");
    expect(await screen.findByText("Requested item: WST_PREVIOUS")).toBeInTheDocument();
    expect(screen.queryByText("Requested item: WST_NOTICE")).not.toBeInTheDocument();
    expect(api.workspaceMounted).toHaveBeenCalledTimes(3);
    expect(api.workspaceUnmounted).toHaveBeenCalledTimes(2);
    expect(onLogin).not.toHaveBeenCalled();
    expect(onLogout).not.toHaveBeenCalled();
    expect(api.endSession).not.toHaveBeenCalled();
  } finally {
    api.request.mockImplementation(previous!);
  }
});

it("removes the private account even when Profile cannot confirm sign-out", async () => {
  function Harness() {
    const [session, setSession] = useState<Session | null>({ loginId: "customer", token: "token" });
    return <MobileApp session={session} experience={experience} host={host} onLogin={setSession} onLogout={() => setSession(null)} />;
  }
  api.endSession.mockRejectedValueOnce(new Error("unconfirmed"));
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(screen.getByRole("button", { name: "Account" }));
  await user.click(await screen.findByRole("button", { name: "Sign out" }));
  expect(await screen.findByText(/server sign-out could not be confirmed/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  expect(screen.getByRole("button", { name: "Sign in for this item" })).toBeVisible();
  expect(api.endSession).toHaveBeenCalledTimes(1);
});

it("preserves the requested item across shared sign-in", async () => {
  function Harness() {
    const [session, setSession] = useState<Session | null>(null);
    return (
      <MobileApp
        session={session}
        experience={experience}
        host={host}
        onLogin={setSession}
        onLogout={() => setSession(null)}
        initialSubmissionCode="WST_REVIEWED"
      />
    );
  }
  const user = userEvent.setup();
  render(<Harness />);
  expect(
    screen.queryByText("Requested item: WST_REVIEWED"),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "Sign in for this item" }),
  );
  expect(screen.getByText("Requested item: WST_REVIEWED")).toBeInTheDocument();
});
it("accepts only a bounded code, never a URL, path or query expression", () => {
  expect(submissionLinkCode("WST_REVIEWED")).toBe("WST_REVIEWED");
  for (const value of [
    "../../other",
    "https://example.com",
    "id?owner=other",
    "a".repeat(181),
    null,
    {},
  ])
    expect(submissionLinkCode(value)).toBeUndefined();
});
it("retains a separate account destination through sign-in and returns to the account menu", async () => {
  history.replaceState({}, "", "/telegram?account=activity&tgWebAppStartParam=launch-context");
  function Harness() {
    const [session, setSession] = useState<Session | null>(null);
    return <MobileApp session={session} experience={experience} host={host} onLogin={setSession} onLogout={() => setSession(null)}/>;
  }
  const user = userEvent.setup();
  render(<Harness/>);
  await user.click(screen.getByRole("button", {name:"Sign in for this item"}));
  await screen.findByRole("heading", {name:"Ownership activity", level:1});
  await screen.findByText("No ownership changes yet");
  await user.click(screen.getByRole("link", {name:"Back to dashboard"}));
  expect(screen.getByRole("navigation", {name:"Dashboard shortcuts"})).toBeInTheDocument();
  expect(location.search).toContain("tgWebAppStartParam=launch-context");
  expect(location.search).toContain("account=overview");
  await user.click(screen.getByRole("link", {name:/^View my items/}));
  expect(location.search).toContain("view=submissions");
  expect(location.search).not.toContain("account=");
  expect(screen.getByRole("button", {name:"Items", current:"page"})).toBeInTheDocument();
});

it.each(["web", "telegram"] as const)("keeps submission reachable from every main %s tab and account detail", async kind => {
  history.replaceState({}, "", kind === "telegram" ? "/telegram" : "/mobile");
  const user = userEvent.setup();
  render(<MobileApp session={{loginId:"customer",token:"token"}} experience={experience} host={{...host,kind}} onLogin={() => {}} onLogout={() => {}}/>);
  for (const name of ["Home", "Centres", "Shop", "Items", "Account"]) {
    await user.click(within(screen.getByRole("navigation", {name:"Main navigation"})).getByRole("button", {name}));
    expect(within(screen.getByRole("region", {name:"Recycling actions"})).getByRole("button", {name:"Submit eWaste"})).toBeEnabled();
  }
  await user.click(screen.getByRole("link", {name:"Wallet"}));
  await screen.findByRole("heading", {name:"Your wallet"});
  await user.click(within(screen.getByRole("region", {name:"Recycling actions"})).getByRole("button", {name:"Submit eWaste"}));
  expect(screen.getByText("New item journey")).toBeInTheDocument();
  expect(screen.queryByRole("region", {name:"Recycling actions"})).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", {name:"Back to submissions"}));
  expect(location.search).toContain("view=submissions");
  expect(location.search).not.toContain("account=");
  expect(screen.getByRole("button", {name:"Items",current:"page"})).toBeInTheDocument();
});

it("continues a submission after sign-in while preserving the Telegram launch and saved draft", async () => {
  history.replaceState({}, "", "/telegram?account=wallet&tgWebAppStartParam=launch-context");
  sessionStorage.setItem("circa.draft.customer", "SAVED_DRAFT");
  sessionStorage.setItem("circa.draft.customer.create", "previous-command");
  function Harness() {
    const [session, setSession] = useState<Session | null>(null);
    return <MobileApp session={session} experience={experience} host={host} onLogin={setSession} onLogout={() => setSession(null)}/>;
  }
  const user = userEvent.setup();
  render(<Harness/>);
  await user.click(screen.getByRole("button", {name:"Submit eWaste"}));
  expect(screen.getByRole("status")).toHaveTextContent("Sign in to submit your eWaste");
  expect(screen.queryByText("New item journey")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", {name:"Sign in for this item"}));
  expect(screen.getByText("New item journey")).toBeInTheDocument();
  expect(sessionStorage.getItem("circa.draft.customer")).toBe("SAVED_DRAFT");
  expect(sessionStorage.getItem("circa.draft.customer.create")).toBeNull();
  await user.click(screen.getByRole("button", {name:"Back to submissions"}));
  expect(location.search).toContain("tgWebAppStartParam=launch-context");
  await user.click(screen.getByRole("button", {name:"Continue saved draft"}));
  expect(screen.getByText("Requested item: SAVED_DRAFT")).toBeInTheDocument();
});

it("clears an unresolved customer session before starting a new submission", async () => {
  api.request.mockRejectedValueOnce(
    new api.ApiError(
      "Customer required: Customer identity is unavailable",
      "ERR_WASTE_CUSTOMER_REQUIRED",
    ),
  );
  function Harness() {
    const [session, setSession] = useState<Session | null>({
      loginId: "missing-customer",
      token: "stale-token",
    });
    return (
      <MobileApp
        session={session}
        experience={experience}
        host={host}
        onLogin={setSession}
        onLogout={() => setSession(null)}
      />
    );
  }
  const user = userEvent.setup();
  render(<Harness />);
  expect(
    await screen.findByText(/Sign in again to continue/),
  ).toBeInTheDocument();
  expect(api.endSession).toHaveBeenCalledOnce();
  expect(screen.queryByText("New item journey")).not.toBeInTheDocument();
  expect(
    screen.getByText(/Sign in to submit your eWaste/),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Submit eWaste" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Sign in for this item" }));
  expect(screen.getByText("New item journey")).toBeInTheDocument();
});

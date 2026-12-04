import {
  render,
  screen,
  waitFor,
  within,
  cleanup,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CircaApp } from "./CircaApp";
import { API, unwrap, saveSession, type Submission } from "./api";
import * as sessionApi from "./api";
vi.mock("./CollectionMap", () => ({
  CollectionMap: () => <div aria-label="Collection centre map">Map</div>,
}));
const experience = {
  journey: { contractVersion: 2, arrivalRadiusMetres: 50, maximumPositionAgeMs: 60000, captureTimeoutMs: 12000, conversationMaximumCharacters: 60 },
  presentation: { sampleMode: true },
  centres: [{ code: "centre-1", name: { en: "Community collection centre" } }],
  categories: [{ code: "TABLET", name: { en: "Tablet" } }],
  itemTypes: [
    { code: "TABLET_DEVICE", categoryCode: "TABLET", name: { en: "Tablet" } },
  ],
};
const submissions: Submission[] = ["APPROVED", "SUBMITTED", "REJECTED"].map(
  (status, i) => ({
    code: "submission-" + i,
    revision: 1,
    submissionStatus: status,
    submittedFacts: { name: "Device " + i, quantity: 1 },
    metadata: {
      submittedAt: "2026-09-01",
      ...(status === "REJECTED"
        ? { publicReason: "Please provide a clearer photo." }
        : {}),
    },
  }),
);
const account = {
  customer: { code: "customer-1", loginId: "customer@example.test" },
  assets: [],
  events: [],
  submissions,
};
const wallet = {
  wallet: { code: "wallet-1" },
  balances: [
    { rewardTypeCode: "points", available: "118", reserved: "3" },
    { rewardTypeCode: "circaCarbon", available: "152", reserved: "0" },
  ],
  entries: [],
};
let calls: { url: string; method: string; body: Record<string, unknown> }[];
let draft: Submission;
beforeEach(() => {
  sessionStorage.clear();
  saveSession(null);
  document.cookie = "nodics_customer_csrf=; Max-Age=0; Path=/";
  history.replaceState({}, "", "/");
  calls = [];
  Object.defineProperty(navigator, "permissions", {
    configurable: true,
    value: { query: vi.fn(async () => ({ state: "granted" })) },
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: vi.fn((resolve) =>
        resolve({
          coords: { latitude: 25, longitude: 55, accuracy: 5 },
          timestamp: Date.now(),
        }),
      ),
    },
  });
  draft = {
    code: "draft-1",
    revision: 1,
    submissionStatus: "DRAFT",
    submittedFacts: {},
    metadata: {},
  };
  vi.stubGlobal("scrollTo", vi.fn());
  HTMLElement.prototype.scrollTo = vi.fn();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      const body =
        typeof options?.body === "string" ? JSON.parse(options.body) : {};
      calls.push({ url: String(url), method: options?.method || "GET", body });
      if (url.includes("/delivery/pages/resolve"))
        return {
          ok: true,
          status: 200,
          json: async () => ({
            result: {
              contractVersion: 0,
              site: "circaSite",
              path: new URL(url, "http://localhost").searchParams.get("path"),
              page: {
                code: "test-home",
                renderer: "circa.page",
                components: (url.includes("%2Faccount%2Fwaste")
                  ? ["wasteWorkspace"]
                  : ["shell", "wallet", "centres"]
                ).map((kind, index) => ({
                  code: kind,
                  renderer: "circa." + kind,
                  rendererContractVersion: 1,
                  properties:
                    kind === "wasteWorkspace"
                      ? {
                          title: "Your items",
                          sections: [
                            { code: "overview", label: "Overview" },
                            { code: "history", label: "Review & history" },
                          ],
                        }
                      : {},
                  index,
                })),
              },
            },
          }),
        };
      let data: unknown;
      if (url.endsWith("/purchases")) data = { orders: [], entitlements: [] };
      else if (url.endsWith("/bids")) data = { bids: [] };
      else if (url.endsWith("/experience")) data = experience;
      else if (url.endsWith("/marketplace")) data = { assets: [], coupons: [] };
      else if (url.endsWith("/customer/browser/authenticate"))
        data = { authToken: "test-customer-token" };
      else if (url.includes("/account/items")) {
        const parsed = new URL(url, "http://localhost");
        const selected = submissions.filter(
          (value) =>
            parsed.searchParams.get("status") !== "REJECTED" ||
            value.submissionStatus === "REJECTED",
        );
        const projection = (value: Submission) => ({
          code: value.code,
          resource: "submissions",
          revision: value.revision,
          photo: null,
          submittedAt: value.metadata?.submittedAt,
          actions: [],
          status: {
            code: value.submissionStatus,
            label: value.submissionStatus,
            tone: "neutral",
            group: value.submissionStatus,
          },
          nextStep: {
            title: "Review recorded",
            description: "Follow the recorded outcome.",
          },
          descriptor: {
            identity: {
              name: value.submittedFacts.name,
              description: "Item description",
            },
            classification: { family: {}, category: {}, itemType: {} },
            condition: { value: "UNKNOWN" },
            physical: { quantity: 1 },
            environment: { assessment: null },
            review: { comment: value.metadata?.publicReason },
          },
        });
        if (parsed.pathname.endsWith("/items"))
          data = {
            contractVersion: 1,
            view: "submissions",
            items: selected.map(projection),
            total: selected.length,
            page: 1,
            pageSize: 12,
            statuses: [
              { code: "ALL", label: "All", count: 3 },
              { code: "REJECTED", label: "Rejected", count: 1 },
            ],
            sorts: [{ code: "RECENT", label: "Recent" }],
            filters: { categories: [], itemTypes: [] },
          };
        else
          data = {
            contractVersion: 1,
            item: projection(
              submissions.find((value) =>
                parsed.pathname.endsWith("/" + value.code),
              )!,
            ),
            relatedAsset: null,
            sourceSubmission: null,
            history: [],
          };
      } else if (url.endsWith("/account")) data = account;
      else if (url.endsWith("/wallet")) data = wallet;
      else if (url === API + "/submissions") {
        draft = { ...draft, submittedFacts: body };
        data = draft;
      } else if (url.endsWith("/arrival")) {
        draft = {
          ...draft,
          revision: draft.revision + 1,
          submittedFacts: {
            ...draft.submittedFacts,
            preferredCollectionPointCode: "centre-1",
          },
        };
        data = {
          draft,
          nextAction: "PHOTO",
          selectedCentre: experience.centres[0],
          nearbyCentres: experience.centres,
          centres: experience.centres,
        };
      } else if (url.endsWith("/messages")) {
        draft = { ...draft, revision: draft.revision + 1 };
        data = {
          message: "Fresh location confirms arrival. Your draft is unchanged.",
          draft,
        };
      } else if (url.endsWith("/draft-1")) data = draft;
      else throw new Error("Unexpected test request " + url);
      return { ok: true, status: 200, json: async () => ({ data }) };
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function signIn() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /^Sign in/ }));
  const dialog = screen.getByRole("dialog", { name: "Welcome back" });
  await user.type(
    within(dialog).getByLabelText("Email address"),
    "customer@example.test",
  );
  await user.type(
    within(dialog).getByLabelText("Password"),
    "example password",
  );
  await user.click(within(dialog).getByRole("button", { name: "Sign in" }));
  await screen.findAllByRole("link", { name: "My Account" });
  return user;
}
describe("connected Circa journeys", () => {
  it("waits for browser session restoration before prompting for sign-in", async () => {
    history.replaceState({}, "", "/account");
    let finishRestore: (value: null) => void = () => undefined;
    vi.spyOn(sessionApi, "restoreSession").mockReturnValue(
      new Promise((resolve) => {
        finishRestore = resolve;
      }),
    );
    render(<CircaApp />);

    expect(screen.getByRole("status")).toHaveTextContent("Checking your account");
    expect(screen.queryByRole("button", { name: "Sign in or register" })).toBeNull();
    finishRestore(null);
    expect(await screen.findByRole("button", { name: "Sign in or register" })).toBeVisible();
  });

  it("provides a focusable target for the keyboard skip link", async () => {
    render(<CircaApp />);

    const skipLink = await screen.findByRole("link", { name: "Skip to content" });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    const mainContent = document.getElementById("main-content");
    expect(mainContent).toHaveAttribute("tabindex", "-1");
    mainContent?.focus();
    expect(mainContent).toHaveFocus();
  });

  it("moves keyboard focus to a changed page without stealing filter-only focus", async () => {
    render(<CircaApp />);
    const user = userEvent.setup();
    const privacy = await screen.findByRole("link", { name: "Privacy" });
    privacy.focus();
    await user.keyboard("{Enter}");
    expect(document.getElementById("main-content")).toHaveFocus();
    const terms = screen.getByRole("link", { name: "Terms" });
    terms.focus();
    history.pushState({}, "", "/privacy?view=policy");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(terms).toHaveFocus();
  });

  it("keeps the complete Enterprise name accessible alongside header controls", async () => {
    const enterpriseCode = "native-private-920001";
    const enterpriseDisplayName = "GreenPerks Retail and Community Services";
    vi.spyOn(sessionApi, "restoreSession").mockResolvedValue({
      kind: "ENTERPRISE", token: "employee-token", loginId: "staff", enterpriseCode, enterpriseDisplayName,
    });
    render(<CircaApp />);
    const accountLink = await screen.findByRole("link", { name: `${enterpriseDisplayName} (${enterpriseCode})` });
    expect(accountLink).toHaveAttribute("title", `${enterpriseDisplayName} (${enterpriseCode})`);
    expect(accountLink).toHaveAttribute("href", "/account");
    expect(accountLink.querySelector("span")).toHaveTextContent(enterpriseDisplayName);
    expect(accountLink.closest(".header-actions")).toHaveClass("enterprise-header-actions");
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: "Enterprise wallet" })).toHaveAttribute("href", "/wallet");
    expect(header.getByRole("button", { name: "Log out" })).toBeEnabled();
    const menu = header.getByRole("button", { name: "Toggle navigation" });
    await userEvent.setup().click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps an unnamed Enterprise generic in the header and preserves its reference", async () => {
    vi.spyOn(sessionApi, "restoreSession").mockResolvedValue({
      kind: "ENTERPRISE", token: "employee-token", loginId: "staff", enterpriseCode: "native-private-920001", enterpriseDisplayName: null,
    });
    render(<CircaApp />);
    const accountLink = await screen.findByRole("link", { name: "Enterprise account (native-private-920001)" });
    expect(accountLink.querySelector("span")).toHaveTextContent(/^Enterprise account$/);
    expect(accountLink).toHaveAttribute("title", "Enterprise account (native-private-920001)");
  });

  it("preserves personal header controls without Enterprise layout constraints", async () => {
    render(<CircaApp />);
    await signIn();
    const header = within(screen.getByRole("banner"));
    const accountLink = header.getByRole("link", { name: "My Account" });
    expect(accountLink.closest(".header-actions")).not.toHaveClass("enterprise-header-actions");
    expect(header.getByRole("button", { name: "Log out" })).toBeEnabled();
    expect(header.getByRole("button", { name: "Toggle navigation" })).toBeEnabled();
  });
  it.each([true, false])("uses the Engagement contact owner and requires its receipt (acknowledged=%s)", async acknowledged => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (...args) => {
      const url = String(args[0]);
      if (url.includes("/delivery/pages/resolve")) {
        const payload = await (await original(...args)).json();
        payload.result.page.components.push({ code: "contact", renderer: "circa.contact", rendererContractVersion: 1, properties: {}, index: 3 });
        return new Response(JSON.stringify(payload), { status: 200 });
      }
      if (url === "/nodics/engagement/v0/public/contact-submissions") {
        calls.push({ url, method: String(args[1]?.method), body: JSON.parse(String(args[1]?.body)) });
        return new Response(JSON.stringify({ data: acknowledged ? { referenceCode: "ENQUIRY-1" } : {} }), { status: 200 });
      }
      return original(...args);
    });
    render(<CircaApp />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Your name"), "Sample Person");
    await user.type(screen.getByLabelText("Email address"), "Person@Example.test");
    await user.type(screen.getByLabelText("Subject"), "Collection enquiry");
    await user.type(screen.getByLabelText("Your message"), "Please explain collection availability.");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    if (acknowledged) await screen.findByText("Keep this reference: ENQUIRY-1");
    else await screen.findByText("Your message was not acknowledged. Please retry.");
    const submitted = calls.filter(call => call.method === "POST");
    expect(submitted).toHaveLength(1);
    expect(submitted[0].url).toBe("/nodics/engagement/v0/public/contact-submissions");
    expect(submitted[0].body).toEqual({ type: "ENQUIRY", contactEmail: "person@example.test", subject: "Collection enquiry",
      message: "From: Sample Person\n\nPlease explain collection availability.", site: "circa", source: "CIRCA_CONTACT_FORM", idempotencyKey: expect.any(String) });
  });
  it("keeps account sections off the item listing and opens each from account navigation", async () => {
    saveSession({ token: "test", loginId: "customer@example.test" });
    history.replaceState({}, "", "/account/items");
    render(<CircaApp />);
    await screen.findByRole("heading", { name: "Device 0" });
    expect(screen.queryByRole("heading", { name: "Your bids" })).not.toBeInTheDocument();
    expect(screen.queryByText("Ownership activity")).not.toBeInTheDocument();
    expect(calls.some(call => /\/(bids|purchases)$/.test(call.url))).toBe(false);
    const user = userEvent.setup();
    for (const [name, path, heading] of [
      ["Bids", "/account/bids", "Your bids"],
      ["Purchases & coupons", "/account/purchases", "Your purchases & coupons"],
      ["Ownership activity", "/account/activity", "Ownership activity"],
    ]) {
      await user.hover(within(screen.getByRole("banner")).getByRole("link", { name: "My Account" }));
      const navigation = screen.getByRole("navigation", { name: "Account navigation" });
      await user.click(within(navigation).getByRole("link", { name: new RegExp("^" + name) }));
      await screen.findByRole("heading", { name: heading, level: 1 });
      expect(location.pathname).toBe(path);
      expect(screen.queryByRole("heading", { name: "Device 0" })).not.toBeInTheDocument();
    }
    await user.click(screen.getByRole("link", { name: "Back to dashboard" }));
    await screen.findByRole("heading", { name: "Your account, at a glance." });
    await user.hover(within(screen.getByRole("banner")).getByRole("link", { name: "My Account" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("navigation", { name: "Account navigation" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "My Account" })).toHaveFocus();
  });
  it("keeps personal values private until login and clears them immediately at logout", async () => {
    render(<CircaApp />);
    await screen.findByLabelText("Collection centre map");
    expect(screen.queryByText("118")).not.toBeInTheDocument();
    const user = await signIn();
    await screen.findByText("118");
    expect(screen.getByText("152")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Log out" }));
    expect(screen.queryByText("118")).not.toBeInTheDocument();
    expect(sessionStorage.getItem("circa.session")).toBeNull();
  });
  it("loads account statuses from the API and shows the recorded rejection reason", async () => {
    saveSession({ token: "test", loginId: "customer@example.test" });
    history.replaceState({}, "", "/account/items");
    render(<CircaApp />);
    await screen.findByRole("heading", { name: "Device 0" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Rejected 1" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Device 0" }),
      ).not.toBeInTheDocument(),
    );
    await user.click(
      screen.getByRole("button", { name: "Quick view: Device 2" }),
    );
    const popup = await screen.findByRole("dialog", { name: "Quick view" });
    await within(popup).findByText("Please provide a clearer photo.");
    expect(location.pathname).toBe("/account/items");
    await user.click(
      within(popup).getByRole("button", { name: "Open full details" }),
    );
    await screen.findByRole("heading", { name: "Device 2" });
    expect(location.pathname).toBe("/account/submissions/submission-2");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(location.search).toContain("status=REJECTED");
    await user.click(screen.getByRole("link", { name: "Your items" }));
    await screen.findByRole("button", { name: "Quick view: Device 2" });
    expect(
      screen.queryByRole("heading", { name: "Device 0" }),
    ).not.toBeInTheDocument();
  });
  it("captures granted location automatically and preserves the journey across help and resume", async () => {
    saveSession({ token: "test", loginId: "customer@example.test" });
    render(<CircaApp />);
    const user = userEvent.setup();
    await screen.findByLabelText("Collection centre map");
    await user.click(
      within(screen.getByRole("region", { name: "Recycling actions" })).getByRole("button", { name: "Submit eWaste" }),
    );
    await screen.findByText("Take a photo. We’ll identify your item.");
    expect(
      screen.queryByRole("button", { name: "Share location" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Message Circa assistant")).toHaveAttribute("maxlength", "60");
    await user.type(
      screen.getByLabelText("Message Circa assistant"),
      "Why location?",
    );
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText(/Fresh location confirms arrival/);
    expect(calls.some((c) => c.url.endsWith("/arrival"))).toBe(true);
    expect(calls.some((c) => /confirm|earn|purchase/.test(c.url))).toBe(false);
    const conversation = calls.find((c) => c.url.endsWith("/messages"));
    expect(conversation?.body.expectedRevision).toBe(2);
    expect(sessionStorage.getItem("circa.draft.customer@example.test")).toBe(
      "draft-1",
    );
    await user.click(
      screen.getByRole("button", { name: "Minimize submission" }),
    );
    await user.click(
      within(screen.getByRole("region", { name: "Recycling actions" })).getByRole("button", { name: "Submit eWaste" }),
    );
    await screen.findByText("Take a photo. We’ll identify your item.");
    expect(screen.getByText("Community collection centre")).toBeInTheDocument();
  });
  it("unwraps supported nested transport envelopes without changing record arrays", () => {
    expect(unwrap({ data: { result: [{ code: "one" }] } })).toEqual([
      { code: "one" },
    ]);
  });
});

it("retains website submission intent through sign-in from a secondary page", async () => {
  history.replaceState({}, "", "/account/wallet");
  render(<CircaApp/>);
  const user = userEvent.setup();
  await user.click(within(screen.getByRole("region", {name:"Recycling actions"})).getByRole("button", {name:"Submit eWaste"}));
  const submission = screen.getByRole("region", {name:"eWaste submission"});
  expect(screen.queryByRole("region", {name:"Recycling actions"})).not.toBeInTheDocument();
  await user.click(within(submission).getByRole("button", {name:"Sign in or register"}));
  const dialog = screen.getByRole("dialog", {name:"Welcome back"});
  await user.type(within(dialog).getByLabelText("Email address"), "customer@example.test");
  await user.type(within(dialog).getByLabelText("Password"), "example password");
  await user.click(within(dialog).getByRole("button", {name:"Sign in"}));
  await within(submission).findByText("Take a photo. We’ll identify your item.");
  expect(location.pathname).toBe("/account/wallet");
  expect(calls.some(call => /confirm|purchase/.test(call.url) && call.method === "POST")).toBe(false);
});

it.each(["ERR_EWASTE_POSITION_IMPRECISE", "ERR_EWASTE_POSITION_ACCURACY_REQUIRED"])("lets a laptop user browse centres after %s without confirming arrival", async code => {
  const original = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (...args) => {
    if (String(args[0]).endsWith("/arrival")) {
      return new Response(JSON.stringify({code, message:"Device accuracy rejected"}), {status:400});
    }
    return original(...args);
  });
  saveSession({token:"test", loginId:"customer@example.test"});
  render(<CircaApp/>);
  const user = userEvent.setup();
  await user.click(within(screen.getByRole("region", {name:"Recycling actions"})).getByRole("button", {name:"Submit eWaste"}));
  const panel = screen.getByRole("region", {name:"eWaste submission"});
  await within(panel).findByRole("heading", {name:"We couldn’t confirm your location"});
  expect(within(panel).queryByText("Finding your nearest centre")).not.toBeInTheDocument();
  expect(within(panel).getByText(/You can still browse collection centres.*Nothing has been submitted/)).toHaveTextContent("Nothing has been submitted.");
  expect(within(panel).queryByLabelText("Take item photo")).not.toBeInTheDocument();
  expect(within(panel).getByRole("button", {name:"Check location again"})).toBeEnabled();
  const browse = within(panel).getByRole("link", {name:"Browse collection centres"});
  expect(browse).toHaveAttribute("href", "/#centres");
  await user.click(browse);
  expect(screen.queryByRole("region", {name:"eWaste submission"})).not.toBeInTheDocument();
  expect(screen.getByLabelText("Collection centre map")).toBeInTheDocument();
  expect(calls.some(call => /prepare|confirm/.test(call.url) && call.method === "POST")).toBe(false);
});

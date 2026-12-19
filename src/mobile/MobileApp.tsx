import { AccountDashboard } from "../AccountDashboard";
import { CustomerUpdates } from "../OutcomeInbox";
import { AccountSectionPage, accountHref, readAccountSection, type AccountDetailSection, type AccountSection } from "../AccountSections";
import { readWasteSelection } from "../features/waste/wasteNavigation";
import { CustomerWasteWorkspace } from "../features/waste/CustomerWasteWorkspace";
import { usePublishedPage } from "../cms";
import { MobileSiteFooter } from "./MobileSiteFooter";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  ClipboardList,
  Home,
  Leaf,
  LogOut,
  MapPin,
  Plus,
  Recycle,
  ShieldCheck,
  ShoppingBag,
  UserRound,
} from "lucide-react";
import {
  API,
  endSession,
  isCustomerIdentityError,
  request,
  type Account,
  type Experience,
  type Session,
  type Submission,
} from "../api";
import { CustomerAuthentication } from "../CustomerAuthentication";
import type { JourneyHost } from "../channels/journeyHost";
import { MobileSubmissionJourney } from "./MobileSubmissionJourney";
import { MobileHeader, MobileNotice } from "./MobilePrimitives";
import "./mobile.css";
import { MobileCentres } from "./MobileCentres";
import { MobileCatalogue } from "./MobileCatalogue";
import {
  catalogueHref,
  emptyCatalogueQuery,
  readMobileCatalogue,
} from "../features/catalogue/catalogueNavigation";

type Tab = "home" | "centres" | "shop" | "submissions" | "account";
const tabs = [
  { code: "home", label: "Home", icon: Home },
  { code: "centres", label: "Centres", icon: MapPin },
  { code: "shop", label: "Shop", icon: ShoppingBag },
  { code: "submissions", label: "Items", icon: ClipboardList },
  { code: "account", label: "Account", icon: UserRound },
] as const;
const isDraft = (item: Submission) =>
  [
    "DRAFT",
    "MEDIA_STAGED",
    "METADATA_SUGGESTED",
    "AWAITING_SUBMITTER_CONFIRMATION",
  ].includes(item.submissionStatus);

/** One mobile product shell; host adapters supply platform capabilities, never domain state. */
export function MobileApp({
  session,
  experience,
  host,
  onLogin,
  onLogout,
  initialSubmissionCode,
}: {
  session: Session | null;
  experience: Experience;
  host: JourneyHost;
  initialSubmissionCode?: string;
  onLogin: (value: Session) => Promise<void> | void;
  onLogout: () => void;
}) {
  const requestedSelection = initialSubmissionCode
    ? { resource: "submissions" as const, code: initialSubmissionCode }
    : readWasteSelection(true);
  const requestedCollection = ["submissions", "assets", "drafts"].includes(
    new URL(window.location.href).searchParams.get("view") || "",
  );
  const requestedAccount = readAccountSection(true);
  const requestedShop = readMobileCatalogue();
  const [catalogueRoute, setCatalogueRoute] = useState(requestedShop || { kind: "ASSET" as const, code: null });
  const accountOverview = new URL(window.location.href).searchParams.get("account") === "overview";
  const [tab, setTab] = useState<Tab>(
      requestedSelection || requestedCollection
        ? session
          ? "submissions"
          : "account"
        : requestedAccount || accountOverview ? "account" : requestedShop ? "shop" : new URL(window.location.href).searchParams.get("tab") === "centres" ? "centres" : "home",
    ),
    [flow, setFlow] = useState<{ code?: string } | null>(null);
  const [accountSection, setAccountSection] = useState<AccountDetailSection | null>(requestedSelection ? null : requestedAccount);
  const [initialTarget, setInitialTarget] = useState(
    requestedSelection || undefined,
  );
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [signInToSubmit, setSignInToSubmit] = useState(false);
  const [returnToShop, setReturnToShop] = useState(false);
  const [sessionInvalid, setSessionInvalid] = useState(false);
  const [sessionNotice, setSessionNotice] = useState("");
  const [account, setAccount] = useState<Account | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const activeTab = useRef(tab);
  activeTab.current = tab;
  const onLogoutRef = useRef(onLogout);
  const [scrolled, setScrolled] = useState(false);
  const cms = usePublishedPage("/", 0);
  const branding = cms.page?.sections.find(
    (section) => section.renderer === "circa.shell",
  )?.properties;
  useEffect(() => {
    onLogoutRef.current = onLogout;
  }, [onLogout]);
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    setAccount(null);
    setError("");
    setSessionInvalid(false);
    if (!session) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void request<Account>(`${API}/account`, session)
      .then((value) => {
        if (active) setAccount(value);
      })
      .catch((cause) => {
        if (!active) return;
        if (isCustomerIdentityError(cause)) {
          setSessionInvalid(true);
          setFlow(null);
          setSignInToSubmit(activeTab.current !== "shop");
          setReturnToShop(activeTab.current === "shop");
          setTab("account");
          setSessionNotice("Sign in again to continue. Your previous session could not be confirmed.");
          void endSession()
            .catch(() => undefined)
            .finally(() => {
              if (active) onLogoutRef.current();
            });
          return;
        }
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Your submissions couldn’t load.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session?.token, session?.loginId, reload]);
  useEffect(() => {
    const visible = () => {
      if (!document.hidden && !flow) refresh();
    };
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [flow, refresh]);
  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
    setScrolled(false);
  }, [tab, flow, accountSection, catalogueRoute]);
  const navigateShop = useCallback((href: string) => {
    history.pushState({}, "", href);
    setCatalogueRoute(readMobileCatalogue() || { kind: "ASSET", code: null });
    setAccountSection(null);
    setInitialTarget(undefined);
    setSignInToSubmit(false);
    setReturnToShop(false);
    setTab("shop");
    if (content.current) content.current.scrollTop = 0;
  }, []);
  const navigateAccount = useCallback((section: AccountSection | "overview") => {
    history.pushState({}, "", accountHref(section, true));
    setAccountSection(section === "items" || section === "overview" ? null : section);
    setInitialTarget(undefined);
    setReturnToShop(false);
    setTab(section === "items" ? "submissions" : "account");
  }, []);
  const backToAccount = useCallback(() => navigateAccount("overview"), [navigateAccount]);
  const navigateUpdate = useCallback((href: string) => {
    history.pushState({}, "", href);
    setInitialTarget(readWasteSelection(true) || undefined);
    setAccountSection(null);
    setReturnToShop(false);
    setTab("submissions");
    // Existing item workspaces observe the same navigation without remounting the host.
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, []);
  useEffect(() => {
    const pop = () => {
      const selected = readAccountSection(true);
      const shop = readMobileCatalogue();
      setInitialTarget(readWasteSelection(true) || undefined);
      setAccountSection(selected);
      if (selected || new URL(window.location.href).searchParams.get("account") === "overview") setTab("account");
      else if (shop) { setCatalogueRoute(shop); setTab("shop"); }
      else if (readWasteSelection(true) || new URL(window.location.href).searchParams.has("view")) setTab("submissions");
      else if (new URL(window.location.href).searchParams.get("tab") === "centres") setTab("centres");
      else setTab("home");
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const navigatePublic = useCallback((destination: "home" | "centres") => {
    const url = new URL(window.location.href);
    for (const key of [
      "account", "shop", "product", "view", "asset", "submission", "tab",
      "status", "categoryCode", "itemTypeCode", "dateFrom", "dateTo", "limit",
      ...Object.keys(emptyCatalogueQuery),
    ]) url.searchParams.delete(key);
    if (destination === "centres") url.searchParams.set("tab", "centres");
    history.pushState({}, "", url.pathname + url.search + url.hash);
    setAccountSection(null);
    setTab(destination);
    setSignInToSubmit(false);
    setReturnToShop(false);
    setSessionNotice("");
    if (content.current) content.current.scrollTop = 0;
    setScrolled(false);
  }, []);
  const home = useCallback(() => navigatePublic("home"), [navigatePublic]);
  useEffect(() => {
    if (!updatesOpen && !flow && tab !== "home" && tab !== "submissions" && tab !== "shop")
      return host.bindBack?.(accountSection && session ? backToAccount : home);
  }, [host, flow, tab, home, updatesOpen, accountSection, session, backToAccount]);
  const beginSubmission = (customer: Session) => {
    // Start a separate item; saved drafts remain available in Items > Drafts.
    sessionStorage.removeItem(`circa.draft.${customer.loginId}.create`);
    setInitialTarget(undefined);
    setFlow({});
  };
  const start = () => {
    if (!session || sessionInvalid) {
      setSignInToSubmit(true);
      setTab("account");
      return;
    }
    beginSubmission(session);
  };
  const leaveFlow = useCallback(() => {
    setFlow(null);
    navigateAccount("items");
    refresh();
  }, [navigateAccount, refresh]);
  const items = account?.submissions || [];
  const saved = items.find(isDraft);

  if (flow && session)
    return (
      <MobileSubmissionJourney
        branding={branding}
        session={session}
        experience={experience}
        host={host}
        code={flow.code}
        onExit={leaveFlow}
        onSubmitted={refresh}
      />
    );
  return (
    <section className="mobile-app" aria-label="Circa mobile app">
      <MobileHeader
        action={
          session ? (
            <CustomerUpdates
              session={session}
              mobile
              host={host}
              onToggle={setUpdatesOpen}
              onNavigate={navigateUpdate}
            />
          ) : undefined
        }
        branding={branding}
        scrolled={scrolled}
        onHome={home}
        title={
          tab === "home"
            ? "Recycle. Reuse. Repeat."
            : tabs.find((item) => item.code === tab)!.label
        }
      />
      <div
        className="mobile-content"
        ref={content}
        onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 48)}
      >
        {tab === "home" && (
          <>
            <div className="mobile-welcome">
              <span className="mobile-eyebrow">
                A fresh start for your electronics
              </span>
              <h1>
                Small actions.
                <br />
                <em>Better tomorrows.</em>
              </h1>
              <p>
                Give the things you no longer use
                <br />a responsible next chapter.
              </p>
            </div>
            <div className="mobile-hero">
              <img
                src="/nodics/media/v0/content/circa-hero-second-life"
                alt="Electronics ready for a second life"
              />
              <div className="mobile-hero-shade" />
              <div className="mobile-hero-copy">
                <span>
                  <Leaf size={15} /> Make room for good
                </span>
                <h2>
                  Your next good
                  <br />
                  thing starts here.
                </h2>
                <button className="mobile-primary" onClick={start}>
                  Recycle an item <Plus size={20} />
                </button>
              </div>
            </div>
            {saved && (
              <button
                className="mobile-resume"
                onClick={() => setFlow({ code: saved.code })}
              >
                <span className="mobile-icon-tile">
                  <ClipboardList size={21} />
                </span>
                <span>
                  <strong>Pick up where you left off</strong>
                  <small>
                    {saved.submittedFacts.name || "Your saved item"}
                  </small>
                </span>
                <ChevronRight size={20} />
              </button>
            )}
            {session && loading && (
              <p className="mobile-caption" role="status">
                Checking your saved submissions…
              </p>
            )}
            {session && error && (
              <MobileNotice retry={refresh}>{error}</MobileNotice>
            )}
            <div className="mobile-section-heading">
              <h2>Close by. Easy to do.</h2>
              <button className="mobile-text" onClick={() => navigatePublic("centres")}>
                Find centres <ArrowRight size={16} />
              </button>
            </div>
            <button
              className="mobile-discovery"
              onClick={() => navigatePublic("centres")}
            >
              <span className="mobile-icon-tile">
                <MapPin size={23} />
              </span>
              <span>
                <strong>Your next collection point</strong>
                <small>Browse locations and plan your visit.</small>
              </span>
              <ChevronRight size={20} />
            </button>
            <div className="mobile-section-heading">
              <h2>A simpler way to recycle</h2>
            </div>
            <ol className="mobile-how">
              <li>
                <span>01</span>
                <div>
                  <strong>Visit a centre</strong>
                  <p>Find a convenient collection point.</p>
                </div>
              </li>
              <li>
                <span>02</span>
                <div>
                  <strong>Show us your item</strong>
                  <p>Take a photo. Check the details.</p>
                </div>
              </li>
              <li>
                <span>03</span>
                <div>
                  <strong>Follow its next chapter</strong>
                  <p>See the review outcome in Submissions.</p>
                </div>
              </li>
            </ol>
            <p className="mobile-brand-note">
              <Leaf size={16} /> Thoughtful recycling, one item at a time.
            </p>
          </>
        )}
        {tab === "centres" && (
          <MobileCentres experience={experience} host={host} onStart={start} />
        )}
        {tab === "shop" && (
          <MobileCatalogue
            route={catalogueRoute}
            session={sessionInvalid ? null : session}
            experience={experience}
            host={updatesOpen ? undefined : host}
            onNavigate={navigateShop}
            onAccount={() => navigateAccount("purchases")}
            onHome={home}
            onLogin={onLogin}
            onComplete={refresh}
          />
        )}
        {tab === "submissions" && (
          <>
            {!session ? (
              <div className="mobile-empty">
                <ClipboardList size={34} />
                <h2>Your items, all together</h2>
                <p>
                  Sign in to see saved items, review outcomes and owned assets.
                </p>
                <button
                  className="mobile-primary"
                  onClick={() => setTab("account")}
                >
                  Sign in
                </button>
              </div>
            ) : (
              <CustomerWasteWorkspace
                session={session}
                mobile
                host={updatesOpen ? undefined : host}
                initialSelection={initialTarget}
                onNavigate={() => setInitialTarget(undefined)}
                onContinue={(code) => {
                  setInitialTarget(undefined);
                  setFlow({ code });
                }}
                onBackToAccount={backToAccount}
                revision={reload}
              />
            )}
          </>
        )}
        {tab === "account" && session && accountSection ? (
          <AccountSectionPage key={accountSection + session.token} section={accountSection} session={session} mobile onBack={backToAccount} onRefresh={refresh}/>
        ) : tab === "account" && (
          <>
            {!session && <span className="mobile-eyebrow">Your space in Circa</span>}
            {!session ? (
              <>
                {signInToSubmit && <p className="mobile-submission-intent" role="status">Sign in to submit your eWaste. We’ll continue with your item next.</p>}
                {sessionNotice && <MobileNotice>{sessionNotice}</MobileNotice>}
                <div className="mobile-account-art">
                  <UserRound size={32} />
                </div>
                {signingOut ? <p role="status">Signing out…</p> : <CustomerAuthentication
                  sample={experience.presentation.sampleMode === true}
                  onLogin={async (value) => {
                    await onLogin(value);
                    setSessionInvalid(false);
                    setSessionNotice("");
                    if (signInToSubmit) {
                      beginSubmission(value);
                      setSignInToSubmit(false);
                    } else if (returnToShop) {
                      setReturnToShop(false);
                      setTab("shop");
                    } else
                      setTab(
                        accountSection || accountOverview ? "account" : initialTarget || requestedCollection
                          ? "submissions"
                          : "home",
                      );
                  }}
                />}
                <div className="mobile-trust">
                  <ShieldCheck size={19} />
                  <p>
                    Use the same Circa account across the website and Telegram.
                  </p>
                </div>
              </>
            ) : (
              <>
                <AccountDashboard session={session} mobile revision={reload} onNavigate={navigateAccount} onStart={start} onItems={(target) => {
                  history.pushState({}, "", target);
                  setAccountSection(null);
                  setInitialTarget(readWasteSelection(true) || undefined);
                  setTab("submissions");
                }}/>
                <button
                  className="mobile-secondary"
                  disabled={signingOut}
                  onClick={async () => {
                    setSigningOut(true);
                    setSessionNotice("");
                    const revocation = endSession();
                    onLogout();
                    try {
                      await revocation;
                      if (activeTab.current === "account") setTab("home");
                    } catch {
                      setSessionNotice(
                        "Browser access was cleared, but server sign-out could not be confirmed. Sign in again to manage the server session.",
                      );
                    } finally {
                      setSigningOut(false);
                    }
                  }}
                >
                  <LogOut size={18} />
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            )}
          </>
        )}
        <MobileSiteFooter content={branding} onHome={home} />
      </div>
      {!(signInToSubmit && !session) && (
        <div className="mobile-submit-bar" role="region" aria-label="Recycling actions">
          <button className="mobile-primary" onClick={start}>
            <Recycle size={22} aria-hidden="true" />
            <span>Submit eWaste</span>
            <ArrowRight size={19} aria-hidden="true" />
          </button>
        </div>
      )}
      <nav className="mobile-tabs" aria-label="Main navigation">
        {tabs.map(({ code, label, icon: Icon }) => (
          <button
            key={code}
            aria-current={tab === code ? "page" : undefined}
            onClick={() => {
              if (code === "account") navigateAccount("overview");
              else if (code === "submissions") navigateAccount("items");
              else if (code === "shop") navigateShop(catalogueHref(catalogueRoute.kind));
              else navigatePublic(code);
              setSignInToSubmit(false);
            }}
          >
            <Icon size={21} strokeWidth={tab === code ? 2.2 : 1.7} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </section>
  );
}

import { ArrowUpRight, Coins, Leaf, Wallet as WalletIcon } from "lucide-react";
import type { Session, Wallet } from "./api";
import { RewardTransfer } from "./RewardTransfer";
import { CarbonHoldings } from "./CarbonHoldings";
import { PartnerRewardConversion } from "./PartnerRewardConversion";
import { HeaderPopover } from "./HeaderPopover";
import { WalletHistory } from "./WalletHistory";

/** Displays balances and ledger entries supplied by the Loyalty-owned wallet API. */
export function CustomerWallet({
  wallet,
  session,
  onRefresh,
}: {
  wallet: Wallet;
  session?: Session;
  onRefresh?: () => void;
}) {
  return (
    <>
      <div className="wallet-cards">
        {[
          { code: "points", label: "Reward points", Icon: Coins },
          { code: "circaCarbon", label: "Carbon units", Icon: Leaf },
        ].map(({ code, label, Icon }) => {
          const balance = wallet.balances.find(
            (item) => item.rewardTypeCode === code,
          );
          return (
            <article
              key={code}
              className={code === "points" ? "points" : "carbon"}
            >
              <Icon size={26} />
              <h2>{label}</h2>
              <strong>{balance?.available ?? 0}</strong>
              <p>Available · {balance?.reserved ?? 0} held</p>
            </article>
          );
        })}
      </div>
      <p className="sample-note">
        Carbon units are rewards. They are separate from CO₂e savings and are
        not issued carbon credits.
      </p>
      {session && <RewardTransfer session={session} onComplete={onRefresh} />}
      {session && (
        <PartnerRewardConversion session={session} onComplete={onRefresh} />
      )}
      {session && <CarbonHoldings session={session} />}
      <WalletHistory
        key={session?.token || wallet.wallet.code}
        entries={wallet.entries}
      >
        {(entries) => (
          <div className="ledger">
            {entries.map((entry) => (
              <div key={entry.code}>
                <span className="ledger-icon">
                  {entry.rewardTypeCode === "points" ? (
                    <Coins size={20} />
                  ) : (
                    <Leaf size={20} />
                  )}
                </span>
                <span>
                  <strong>
                    {entry.entryType.replaceAll("_", " ").toLowerCase()}
                  </strong>
                  <small>
                    {entry.sourceCode} ·{" "}
                    {new Date(entry.postedAt).toLocaleDateString("en-GB")}
                  </small>
                </span>
                <span>
                  <strong>{entry.amount}</strong>
                  <small>
                    {entry.rewardTypeCode === "points"
                      ? "points"
                      : "carbon units"}
                  </small>
                </span>
              </div>
            ))}
          </div>
        )}
      </WalletHistory>
    </>
  );
}

/** Show the participant’s wallet in the application header. */
export function HeaderWallet({
  wallet,
  error,
  onRefresh,
}: {
  wallet: Wallet | null;
  error: string;
  onRefresh: () => void;
}) {
  return (
    <HeaderPopover
      href="/account/wallet"
      label="Wallet"
      title="Your wallet"
      icon={<WalletIcon size={21} />}
    >
      {(close) => (
        <>
          {error ? (
            <div role="alert">
              <p>{error}</p>
              <button className="secondary" onClick={onRefresh}>
                Retry
              </button>
            </div>
          ) : !wallet ? (
            <p role="status">Loading your wallet…</p>
          ) : (
            <>
              <div className="header-wallet-balances">
                {[
                  { code: "points", label: "Reward points", Icon: Coins },
                  { code: "circaCarbon", label: "Carbon units", Icon: Leaf },
                ].map(({ code, label, Icon }) => {
                  const balance = wallet.balances.find(
                    (item) => item.rewardTypeCode === code,
                  );
                  return (
                    <div className="header-wallet-balance" key={code}>
                      <Icon size={24} />
                      <div>
                        <small>{label}</small>
                        <strong>{balance?.available ?? 0}</strong>
                        <small>Available · {balance?.reserved ?? 0} held</small>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="header-wallet-note">
                Carbon units are rewards. They are separate from CO₂e savings
                and are not issued carbon credits.
              </p>
            </>
          )}
          <a
            className="header-wallet-link"
            href="/account/wallet"
            onClick={close}
          >
            Open wallet <ArrowUpRight size={17} />
          </a>
        </>
      )}
    </HeaderPopover>
  );
}

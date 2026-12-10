"use client";

import { ChevronRight, HeartPulse } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { IconBadge } from "@/components/ui/StatTile";
import { useOwletLive } from "@/lib/owlet/client";
import type { OwletLive, OwletReading } from "@/lib/owlet/types";
import { useUnits } from "@/lib/store";
import { ms } from "@/lib/time";
import { num } from "./format";
import { OwletStatusPill, TestDataBanner, TryDemoButton } from "./StatusPill";

export const DISCLAIMER =
  "Owlet readings are informational monitoring data, shown as Home Assistant reports them. They are not a medical device, a diagnosis or an emergency alert; alarms come from the Owlet app and base station.";

export function BigReading({ label, r, digits = 0, unit }: { label: string; r: OwletReading; digits?: number; unit?: string | null }) {
  const shownUnit = unit === undefined ? r.unit : unit;
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="font-display mt-1 text-display leading-none text-ink tabular">
        {num(r.value, digits)}
        {r.value !== null && shownUnit && <span className="ml-1 text-[0.5em] font-bold text-muted">{shownUnit}</span>}
      </p>
    </div>
  );
}

/** Statuses where Our Baby didn't ask Home Assistant at all (so "checked" would be untrue). */
const NOT_ASKED = new Set(["not-configured", "token-rejected", "blocked"]);

/** "Last reading 2:14 AM" / "Checked 2:15 AM": always says how old the numbers are. */
export function Freshness({ data }: { data: OwletLive }) {
  const u = useUnits();
  if (NOT_ASKED.has(data.status)) return <span className="text-caption text-muted">Home Assistant not asked</span>;
  return (
    <span className="text-caption text-muted tabular">
      {data.lastReadingAt ? `Last reading ${u.time(ms(data.lastReadingAt))}` : "No reading yet"}
      {" · "}
      Checked {u.time(ms(data.checkedAt))}
    </span>
  );
}

/** Compact Owlet card for the Sleep overview. */
export function OwletSummaryCard() {
  const { data, loading } = useOwletLive();
  const empty: OwletReading = { value: null, unit: null, at: null };
  return (
    <Card className="mt-4 p-4">
      {data?.fixture && <TestDataBanner />}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <IconBadge tone="sleep" size="sm">
            <HeartPulse className="size-4" />
          </IconBadge>
          <div className="min-w-0">
            <p className="truncate text-callout font-extrabold text-ink">Owlet sock</p>
            <p className="truncate text-micro font-bold text-muted">via Home Assistant</p>
          </div>
        </div>
        <OwletStatusPill status={data?.status ?? null} loading={loading} />
      </div>
      {data?.status === "not-configured" ? (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-caption text-muted">
            Connect Home Assistant to see the sock&rsquo;s readings here. Everything else works without it.
          </p>
          <TryDemoButton />
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <BigReading label="Heart rate" r={data?.heartRate ?? empty} unit="bpm" />
          <BigReading label="SpO₂" r={data?.spo2 ?? empty} unit="%" />
        </div>
      )}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line/60 pt-3">
        {data && !NOT_ASKED.has(data.status) ? <Freshness data={data} /> : <span className="text-caption text-muted">Informational, not medical</span>}
        <Link href="/sleep/live" className="press -mr-2 inline-flex h-10 shrink-0 items-center gap-0.5 rounded-[12px] px-2 text-caption font-extrabold text-primary hover:bg-sunk">
          {data?.status === "not-configured" ? "How to connect" : "Live"}
          <ChevronRight className="size-4" />
        </Link>
      </div>
    </Card>
  );
}

function Steps({ children }: { children: ReactNode }) {
  return <ol className="mt-3 list-decimal space-y-2 pl-5 text-caption text-ink marker:font-extrabold marker:text-muted">{children}</ol>;
}

const Code = ({ children }: { children: ReactNode }) => (
  <code className="rounded-[6px] bg-sunk px-1.5 py-0.5 font-mono text-[12px] text-ink">{children}</code>
);

/** What to do for statuses the parents can fix. Our Baby never changes Home Assistant. */
export function OwletSetupHelp({ data }: { data: OwletLive }) {
  let title = "";
  let body: ReactNode = null;
  switch (data.status) {
    case "not-configured":
      title = "Connect Home Assistant";
      body = (
        <>
          <p className="mt-1 text-caption text-muted">
            Our Baby reads the Owlet sensors your Home Assistant already has. It never logs in to Owlet and never changes
            anything in Home Assistant.
          </p>
          <Steps>
            <li>
              In Home Assistant: Settings → People → Users → add <strong>Our Baby reader</strong>, <em>not</em> an
              administrator, local network only.
            </li>
            <li>Sign in as that user once: Profile → Security → Long-lived access tokens → Create token.</li>
            <li>
              Put it in <Code>apps/web/.env.local</Code> (git-ignored):
              <pre className="mt-1.5 overflow-x-auto rounded-[10px] bg-sunk p-2.5 font-mono text-[12px] leading-5 text-ink">
                HA_URL=https://your-home-assistant-address:8123{"\n"}HA_TOKEN=paste-the-token-here
              </pre>
            </li>
            <li>
              Restart Our Baby. The address and token stay on Our Baby&rsquo;s server; this page never sees them. (The
              exact address is in <Code>docs/owlet/ARCHITECTURE-PLAN.md</Code>.)
            </li>
          </Steps>
        </>
      );
      break;
    case "token-rejected":
      title = "Home Assistant refused the token";
      body = (
        <Steps>
          <li>Our Baby stopped asking at once: Home Assistant blocks a computer after 5 refused logins.</li>
          <li>Create a new long-lived token for the Our Baby reader user.</li>
          <li>
            Replace <Code>HA_TOKEN</Code> in <Code>apps/web/.env.local</Code> and restart Our Baby. A new token resumes
            the connection by itself.
          </li>
        </Steps>
      );
      break;
    case "blocked":
      title = "Home Assistant refused this computer";
      body = (
        <Steps>
          <li>An HTTP 403 usually means this computer&rsquo;s address was banned after failed logins. Our Baby stopped asking.</li>
          <li>
            If so, the ban is in <Code>ip_bans.yaml</Code> on the home server and needs a Home Assistant restart to lift.
            That&rsquo;s your call; Our Baby never touches the server.
          </li>
          <li>
            Then delete <Code>apps/web/.ha-token-rejected.json</Code> (or set a new token) so Our Baby tries again.
          </li>
        </Steps>
      );
      break;
    case "not-found":
      title = "No Owlet sock in Home Assistant";
      body = (
        <p className="mt-1 text-caption text-muted">
          Home Assistant answered, but this user can&rsquo;t see any <Code>*owlet*sock*</Code> sensors. Check that the
          Owlet integration is running.
        </p>
      );
      break;
    case "unreachable":
      title = "Home Assistant didn't answer";
      body = (
        <p className="mt-1 text-caption text-muted">
          {data.detail} Our Baby keeps trying every 15 seconds while this page is open. Is this computer on the home
          network?
        </p>
      );
      break;
    default:
      return null;
  }
  return (
    <Card className="p-4">
      <h3 className="text-headline font-extrabold text-ink">{title}</h3>
      {body}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line/60 pt-3">
        <p className="text-caption text-muted">Want to see how it works first?</p>
        <TryDemoButton />
      </div>
    </Card>
  );
}

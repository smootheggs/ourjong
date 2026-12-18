import { DIFFICULTIES } from "../difficulty";
import type { ThemeId } from "../settings";
import { onlineServer } from "../network/server";
import { cleanServerUrl, resetSettings, updateSettings, useSettings } from "../settings";
import { Glass, GlassButton, Row, Screen, ScreenHeader, SectionLabel, Segmented, Title, Toggle } from "../ui/kit";
import { COIN_GRADIENT, GOLD_DEEP, GOLD_GRADIENT, INK, INK_DIM, LINE } from "../ui/theme";
import { COMPACT_QUERY, useMedia } from "../ui/useMedia";
import { useEffect, useState } from "react";
import { DOWNLOAD_URL, checkForUpdate, inApp, useUpdate } from "../update";
import type { UpdateInfo } from "../update";
import { QrCode } from "../ui/QrCode";

/**
 * Settings and About (mockup: "Out of dev · phone: Settings and About"). Everything here is
 * saved on this device only; nothing about players or games is.
 */
export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const settings = useSettings();
  const [confirmReset, setConfirmReset] = useState(false);
  const compact = useMedia(COMPACT_QUERY);
  const [tab, setTab] = useState<Tab>("look");

  const about = (
    <>
      <Glass label="About this build" accent="rgba(242,177,52,0.55)" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
          <span style={{ fontSize: 18, fontWeight: 700 }}>SlothLynx {__APP_VERSION__}</span>
          <span
            style={{
              height: 24,
              padding: "0 10px",
              borderRadius: 999,
              background: "rgba(242,177,52,0.18)",
              color: "var(--th-gold-soft, #ffe3a1)",
              fontSize: 12,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
            }}
          >
            Offline
          </span>
        </div>
        <span style={{ fontSize: 13, lineHeight: 1.45, color: INK_DIM }}>
          Plays with no connection. Play Together uses your Wi-Fi (or a game server you set up), so the app may use the network; it asks for nothing else. In the app, SlothLynx looks for a newer
          version once a day on the project's GitHub releases.
        </span>
      </Glass>
      <UpdateCard />
      <ShareCard />
    </>
  );
  const look = (
    <>
      <SectionLabel>Theme</SectionLabel>
      <Glass style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        <div role="radiogroup" aria-label="Theme" style={{ display: "flex", gap: 8 }}>
          {THEMES.map((t) => (
            <ThemeChoice key={t.id} theme={t} selected={!settings.matchPhone && settings.theme === t.id} onPick={() => updateSettings({ theme: t.id, matchPhone: false })} />
          ))}
        </div>
        <div style={{ height: 1, background: LINE }} />
        <Toggle label="Match the phone" hint="White by day, OLED black when the phone is dark" checked={settings.matchPhone} onChange={(matchPhone) => updateSettings({ matchPhone })} />
        <span style={{ fontSize: 13, lineHeight: 1.45, color: INK_DIM, padding: "0 4px 4px" }}>
          Tiles, boards, pieces and the gold coin look the same in every theme. Only the room around them changes.
        </span>
      </Glass>
    </>
  );
  const table = (
    <>
      <SectionLabel>At the table</SectionLabel>
      <Glass style={{ padding: "2px 16px" }}>
        <Toggle label="Sounds" checked={settings.sound} onChange={(sound) => updateSettings({ sound })} />
        <div style={{ height: 1, background: "rgba(var(--th-hi-rgb, 255,255,255), 0.08)" }} />
        <Toggle label="Haptics" hint="A tiny buzz on dice and tiles, where the device allows it" checked={settings.haptics} onChange={(haptics) => updateSettings({ haptics })} />
        <div style={{ height: 1, background: "rgba(var(--th-hi-rgb, 255,255,255), 0.08)" }} />
        <Toggle label="Coach on for new games" checked={settings.coachDefault} onChange={(coachDefault) => updateSettings({ coachDefault })} />
        <div style={{ height: 1, background: "rgba(var(--th-hi-rgb, 255,255,255), 0.08)" }} />
        <Toggle
          label="Board on the right"
          hint="On a screen held sideways, for playing with the right hand"
          checked={settings.boardSide === "right"}
          onChange={(right) => updateSettings({ boardSide: right ? "right" : "left" })}
        />
      </Glass>

      <SectionLabel>Bots</SectionLabel>
      <Glass style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        <Segmented
          label="Bot strength"
          value={settings.botLevel}
          onChange={(botLevel) => updateSettings({ botLevel })}
          choices={DIFFICULTIES.map((d) => ({ value: d.level, label: d.label, hint: d.hint }))}
        />
        <span style={{ fontSize: 13, color: INK_DIM, padding: "0 4px" }}>{DIFFICULTIES.find((d) => d.level === settings.botLevel)?.hint}</span>
      </Glass>
    </>
  );
  const saved = (
    <>
      <SectionLabel>Play together online</SectionLabel>
      <ServerField value={settings.serverUrl} />
      <SectionLabel>Saved on this device</SectionLabel>
      <Glass style={{ padding: "10px 16px" }}>
        <Row last>
          <span style={{ fontSize: 13, lineHeight: 1.4, color: INK_DIM }}>Only these settings are saved. Names, hands and the ledger are forgotten when the app closes.</span>
          <GlassButton
            onClick={() => {
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              resetSettings();
              setConfirmReset(false);
            }}
            style={{ flex: "none", borderColor: "rgba(254,202,202,0.5)", color: "var(--th-danger, #fecaca)", borderRadius: 999 }}
          >
            {confirmReset ? "Tap to confirm" : "Reset"}
          </GlassButton>
        </Row>
      </Glass>
    </>
  );

  return (
    <Screen felt="table" maxWidth={560} label="Settings">
      <ScreenHeader glyph="麻" onBack={onBack} backLabel="Back" />
      <Title sub="Saved on this device, for every table">Settings</Title>
      {compact ? (
        <>
          {/* A phone: one part at a time, so nothing needs scrolling. */}
          <div
            role="tablist"
            aria-label="Settings"
            style={{ display: "flex", gap: 4, padding: 3, borderRadius: 999, background: "rgba(var(--th-lo-rgb, 0,0,0), 0.25)", border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.12)" }}
          >
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`settings-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`settings-panel-${t.id}`}
                className="ojk-btn"
                onClick={() => setTab(t.id)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 40,
                  border: 0,
                  borderRadius: 999,
                  fontSize: 14,
                  fontWeight: tab === t.id ? 700 : 500,
                  cursor: "pointer",
                  background: tab === t.id ? GOLD_GRADIENT : "transparent",
                  color: tab === t.id ? "#2a1a08" : INK,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`} style={{ display: "flex", flexDirection: "column", gap: "inherit" }}>
            {tab === "look" && look}
            {tab === "table" && table}
            {tab === "about" && (
              <>
                {about}
                {saved}
              </>
            )}
          </div>
        </>
      ) : (
        <>
          {about}
          {look}
          {table}
          {saved}
        </>
      )}
    </Screen>
  );
}

type Tab = "look" | "table" | "about";
const TABS: readonly { id: Tab; label: string }[] = [
  { id: "look", label: "Look" },
  { id: "table", label: "Table" },
  { id: "about", label: "About" },
];

const THEMES: readonly { id: ThemeId; label: string; ground: string; edge: string }[] = [
  { id: "felt", label: "Felt", ground: "radial-gradient(ellipse at 50% 38%, #1f6b53 0%, #134a39 42%, #0b2a21 100%)", edge: "#c9bd98" },
  { id: "oled", label: "OLED black", ground: "#000000", edge: "#c9bd98" },
  { id: "white", label: "White", ground: "#ffffff", edge: "#9e9068" },
];

/** One theme, shown as a little table: its ground, the coin and three tiles. */
function ThemeChoice({ theme, selected, onPick }: { theme: (typeof THEMES)[number]; selected: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      style={{
        flex: "1 1 0",
        minWidth: 0,
        padding: 8,
        borderRadius: 16,
        border: selected ? `2px solid ${GOLD_DEEP}` : `1px solid ${LINE}`,
        background: selected ? "rgba(242,177,52,0.12)" : "transparent",
        color: INK,
        font: "inherit",
        cursor: "pointer",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        alignItems: "stretch",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: "relative",
          height: "clamp(44px, 9vh, 72px)",
          borderRadius: 10,
          background: theme.ground,
          border: "1px solid rgba(128,128,128,0.35)",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          gap: 4,
          paddingBottom: 10,
          boxSizing: "border-box",
        }}
      >
        <span style={{ position: "absolute", top: 8, left: 8, width: 18, height: 18, borderRadius: "50%", background: COIN_GRADIENT }} />
        {[0, 1, 2].map((i) => (
          <span key={i} style={{ width: 16, height: 22, borderRadius: 3, background: "#fbf7ea", border: `1px solid ${theme.edge}`, boxShadow: `0 2px 0 ${theme.edge}` }} />
        ))}
      </span>
      <span style={{ fontSize: 14, fontWeight: selected ? 700 : 500, color: selected ? GOLD_DEEP : INK, textAlign: "center" }}>{theme.label}</span>
    </button>
  );
}

/**
 * The online game server's address, when it isn't the one this build comes with (apps/worker on
 * Cloudflare, or apps/server run wherever you like). Saved when you leave the field or press
 * Enter; anything that isn't an http(s) address is refused with a note.
 */
function ServerField({ value }: { value: string }) {
  const builtIn = onlineServer("");
  const [text, setText] = useState(value);
  const [bad, setBad] = useState(false);
  useEffect(() => setText(value), [value]);
  const save = () => {
    const clean = cleanServerUrl(text);
    setBad(text.trim() !== "" && clean === "");
    if (clean !== "" || text.trim() === "") {
      updateSettings({ serverUrl: clean });
      setText(clean);
    }
  };
  return (
    <Glass style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>Game server</span>
        <input
          type="url"
          inputMode="url"
          value={text}
          placeholder={builtIn ? new URL(builtIn).host : "https://your-server.example"}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setBad(false);
          }}
          onBlur={save}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          aria-invalid={bad}
          style={{
            height: 44,
            padding: "0 14px",
            borderRadius: 12,
            border: `1px solid ${bad ? "var(--th-danger, #fecaca)" : LINE}`,
            background: "rgba(var(--th-lo-rgb, 0,0,0), 0.25)",
            color: INK,
            font: "inherit",
            fontSize: 15,
            outline: "none",
          }}
        />
      </label>
      <span role={bad ? "alert" : undefined} style={{ fontSize: 13, lineHeight: 1.4, color: bad ? "var(--th-danger, #fecaca)" : INK_DIM }}>
        {bad
          ? "That isn't a web address (https://…)."
          : builtIn
            ? "Online play uses SlothLynx's own server. Put another address here only to use your own; leave it empty for the usual one."
            : "Only needed to play over the internet. Tables on the same Wi-Fi need no server."}
      </span>
    </Glass>
  );
}

/** Is there a newer version? The app checks once a day by itself; this checks now. */
function UpdateCard() {
  const daily = useUpdate();
  const [now, setNow] = useState<UpdateInfo | null | "checking" | "failed">(null);
  const info = now && typeof now === "object" ? now : daily;
  if (!inApp())
    return (
      <Glass label="Updates" style={{ padding: "12px 16px" }}>
        <span style={{ fontSize: 13, lineHeight: 1.45, color: INK_DIM }}>This website is always the newest version. For the Android app, scan the code below.</span>
      </Glass>
    );
  const check = () => {
    setNow("checking");
    void checkForUpdate().then((r) => setNow(r ?? "failed"));
  };
  return (
    <Glass label="Updates" style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
      <span role="status" style={{ fontSize: 14, lineHeight: 1.45 }}>
        {now === "checking"
          ? "Checking GitHub for a newer version…"
          : now === "failed"
            ? "Couldn't reach GitHub. Check the connection and try again."
            : info?.newer
              ? `SlothLynx ${info.latest} is out (you have ${__APP_VERSION__}).`
              : info
                ? `You have the newest version (${__APP_VERSION__}).`
                : `You have ${__APP_VERSION__}.`}
      </span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {info?.newer && (
          <a href={DOWNLOAD_URL} target="_blank" rel="noopener noreferrer" style={{ ...linkButton, background: GOLD_GRADIENT, color: "#2a1a08" }}>
            Download {info.latest}
          </a>
        )}
        <GlassButton onClick={check} disabled={now === "checking"}>
          Check now
        </GlassButton>
      </div>
      {info?.newer && <span style={{ fontSize: 12, lineHeight: 1.45, color: INK_DIM }}>The browser downloads it; open the file to install it over this one. Your games and settings stay.</span>}
    </Glass>
  );
}

/** A QR code for the newest Android app, for someone at the table who wants it too. */
function ShareCard() {
  return (
    <Glass label="Share SlothLynx" style={{ padding: 14, display: "flex", alignItems: "center", gap: 14 }}>
      <div style={{ background: "#fff", padding: 8, borderRadius: 12, flex: "none", lineHeight: 0 }}>
        <QrCode text={DOWNLOAD_URL} size={132} label="QR code to download the SlothLynx Android app" />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>Get the Android app</span>
        <span style={{ fontSize: 13, lineHeight: 1.45, color: INK_DIM }}>Scan with a phone camera to download the newest version. Android asks once to allow installing from the browser.</span>
        <a href={DOWNLOAD_URL} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: "var(--th-gold-soft, #ffe3a1)", overflowWrap: "anywhere" }}>
          {DOWNLOAD_URL.replace(/^https:\/\//, "")}
        </a>
      </div>
    </Glass>
  );
}

const linkButton = {
  minHeight: 40,
  padding: "0 16px",
  borderRadius: 999,
  display: "inline-flex",
  alignItems: "center",
  fontSize: 14,
  fontWeight: 700,
  textDecoration: "none",
} as const;

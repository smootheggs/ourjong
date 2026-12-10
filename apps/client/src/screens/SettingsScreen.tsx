import { DIFFICULTIES } from "../difficulty";
import { resetSettings, updateSettings, useSettings } from "../settings";
import { Glass, GlassButton, Row, Screen, ScreenHeader, SectionLabel, Segmented, Title, Toggle } from "../ui/kit";
import { INK_DIM } from "../ui/theme";
import { useState } from "react";

/**
 * Settings and About (mockup: "Out of dev · phone: Settings and About"). Everything here is
 * saved on this device only; nothing about players or games is.
 */
export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const settings = useSettings();
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <Screen felt="table" maxWidth={560} label="Settings">
      <ScreenHeader glyph="麻" onBack={onBack} backLabel="Back" />
      <Title sub="Saved on this device, for every table">Settings</Title>

      <Glass label="About this build" accent="rgba(242,177,52,0.55)" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
          <span style={{ fontSize: 18, fontWeight: 700 }}>Ourjong {__APP_VERSION__}</span>
          <span style={{ height: 24, padding: "0 10px", borderRadius: 999, background: "rgba(242,177,52,0.18)", color: "#ffe3a1", fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center" }}>
            Offline
          </span>
        </div>
        <span style={{ fontSize: 13, lineHeight: 1.45, color: INK_DIM }}>
          Plays with no connection and asks for no permissions. Updates arrive through Obtainium from the project's GitHub releases.
        </span>
      </Glass>

      <SectionLabel>At the table</SectionLabel>
      <Glass style={{ padding: "2px 16px" }}>
        <Toggle label="Sounds" checked={settings.sound} onChange={(sound) => updateSettings({ sound })} />
        <div style={{ height: 1, background: "rgba(255,255,255,0.08)" }} />
        <Toggle
          label="Haptics"
          hint="A tiny buzz on dice and tiles, where the device allows it"
          checked={settings.haptics}
          onChange={(haptics) => updateSettings({ haptics })}
        />
        <div style={{ height: 1, background: "rgba(255,255,255,0.08)" }} />
        <Toggle label="Coach on for new games" checked={settings.coachDefault} onChange={(coachDefault) => updateSettings({ coachDefault })} />
      </Glass>

      <SectionLabel>Bots</SectionLabel>
      <Glass style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        <Segmented
          label="Bot strength"
          value={settings.botLevel}
          onChange={(botLevel) => updateSettings({ botLevel })}
          choices={DIFFICULTIES.map((d) => ({ value: d.level, label: d.label, hint: d.hint }))}
        />
        <span style={{ fontSize: 13, color: INK_DIM, padding: "0 4px" }}>
          {DIFFICULTIES.find((d) => d.level === settings.botLevel)?.hint}
        </span>
      </Glass>

      <SectionLabel>Saved on this device</SectionLabel>
      <Glass style={{ padding: "10px 16px" }}>
        <Row last>
          <span style={{ fontSize: 13, lineHeight: 1.4, color: INK_DIM }}>
            Only these settings are saved. Names, hands and the ledger are forgotten when the app closes.
          </span>
          <GlassButton
            onClick={() => {
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              resetSettings();
              setConfirmReset(false);
            }}
            style={{ flex: "none", borderColor: "rgba(254,202,202,0.5)", color: "#fecaca", borderRadius: 999 }}
          >
            {confirmReset ? "Tap to confirm" : "Reset"}
          </GlassButton>
        </Row>
      </Glass>
    </Screen>
  );
}

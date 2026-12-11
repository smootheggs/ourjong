import { WORD_PACKS, packLanguages, wordsFrom } from "@ourjong/night";
import { Glass, Ivory, ScreenHeader, Title, Toggle } from "../../ui/kit";
import { INK_DIM, PLAYER_COLOURS } from "../../ui/theme";

const LANGUAGE_NAMES: Record<string, string> = { en: "English", es: "Español", de: "Deutsch", zh: "中文", ja: "日本語" };

/** Word packs for Imposter and Who Am I? (mockup "Word packs · phone"). */
export function PacksScreen({ packIds, onPackIds, onBack }: { packIds: readonly string[]; onPackIds: (ids: string[]) => void; onBack: () => void }) {
  const on = new Set(packIds);
  const words = wordsFrom(on).length;
  const languages = packLanguages();
  return (
    <>
      <ScreenHeader glyph="夜" title="Word packs" onBack={onBack} backLabel="Back to Game Night" />
      <Title sub={`For Imposter and Who Am I?. Written for SlothLynx, all offline. ${languages.length === 1 ? `In ${LANGUAGE_NAMES[languages[0]!] ?? languages[0]} for now.` : ""}`}>Word packs</Title>
      <Glass as="div" style={{ padding: "0 14px", marginTop: 12 }}>
        <ul aria-label="Packs" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {WORD_PACKS.map((pack, i) => (
            <li key={pack.id} style={{ display: "flex", alignItems: "center", gap: 12, borderBottom: i === WORD_PACKS.length - 1 ? "none" : "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.08)" }}>
              <Ivory w={34} h={40}>
                <span style={{ fontSize: 17, fontWeight: 800 }}>{pack.name[0]}</span>
                <span style={{ width: 16, height: 3, borderRadius: 2, background: PLAYER_COLOURS[(i + 2) % PLAYER_COLOURS.length] }} />
              </Ivory>
              <div style={{ flex: 1 }}>
                <Toggle
                  label={pack.name}
                  hint={`${pack.words.length} words`}
                  checked={on.has(pack.id)}
                  onChange={(next) => onPackIds(WORD_PACKS.filter((p) => (p.id === pack.id ? next : on.has(p.id))).map((p) => p.id))}
                />
              </div>
            </li>
          ))}
        </ul>
      </Glass>
      <p role="status" style={{ margin: "14px 4px", textAlign: "center", fontSize: 13, color: words === 0 ? "#ffb4c0" : INK_DIM }}>
        {words === 0 ? "Switch on at least one pack to play" : `${on.size} ${on.size === 1 ? "pack" : "packs"} on · ${words} words in play`}
      </p>
    </>
  );
}

import { leaders, totals } from "@ourjong/night";
import type { ImposterMatch, NightPlayer, ScorePad, WhoAmIMatch } from "@ourjong/night";
import { Glass, Ivory, ScreenHeader, SectionLabel, Title } from "../../ui/kit";
import { INK_DIM, SERIF } from "../../ui/theme";
import { Note, colourOf } from "../parts";

/**
 * Tonight, wrapped up (mockup "Past nights · phone"). Everything here is from this session only:
 * close the app and it's gone, like the mahjong ledger.
 */
export function TonightScreen({ players, imposter, whoAmI, pad, onBack }: { players: readonly NightPlayer[]; imposter: ImposterMatch; whoAmI: WhoAmIMatch; pad: ScorePad; onBack: () => void }) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name ?? "Someone who left";

  const rounds = imposter.rounds.length;
  const caught = imposter.rounds.filter((r) => r.outcome.caught).length;
  const escapes = new Map<string, number>();
  for (const r of imposter.rounds) if (!r.outcome.caught) for (const id of r.imposterIds) escapes.set(id, (escapes.get(id) ?? 0) + 1);
  const bestLiar = [...escapes.entries()].sort((a, b) => b[1] - a[1])[0];
  const topImposter = Object.entries(imposter.scores).sort((a, b) => b[1] - a[1])[0];
  const padPlayed = pad.rounds.some((row) => row.some((c) => c !== null));
  const padLeaders = leaders(pad).map((i) => pad.playerIds[i]!).filter((id) => byId.has(id));
  const padTotals = totals(pad);

  const awards: { title: string; who: string; why: string; colour: string }[] = [];
  if (bestLiar) awards.push({ title: "Best poker face", who: name(bestLiar[0]), why: bestLiar[1] === 1 ? "got away with it once" : `got away with it ${bestLiar[1]} times`, colour: "#b48cff" });
  if (topImposter && topImposter[1] > 0) awards.push({ title: "Imposter champion", who: name(topImposter[0]), why: `${topImposter[1]} points`, colour: "#e86a7a" });
  const quickest = [...whoAmI.rounds].sort((a, b) => b.score - a.score)[0];
  if (quickest && quickest.score > 0) awards.push({ title: "Quickest guesser", who: name(quickest.guesser), why: `${quickest.score} in one round!`, colour: "#ffb37a" });
  if (padPlayed && padLeaders.length > 0) awards.push({ title: pad.lowWins ? "Lowest on the pad" : "Top of the pad", who: padLeaders.map(name).join(" & "), why: `${padTotals[pad.playerIds.indexOf(padLeaders[0]!)]} points`, colour: "#7ec8f2" });

  const games: { name: string; line: string; mark: string }[] = [];
  if (rounds > 0) games.push({ name: "Imposter", line: `Imposter caught ${caught} ${caught === 1 ? "time" : "times"} out of ${rounds}`, mark: "?" });
  if (whoAmI.rounds.length > 0) games.push({ name: "Who Am I?", line: `${whoAmI.rounds.length} ${whoAmI.rounds.length === 1 ? "round" : "rounds"}, ${whoAmI.rounds.reduce((a, r) => a + r.score, 0)} words guessed`, mark: "!" });
  if (padPlayed) games.push({ name: "Score pad", line: `${pad.rounds.length} ${pad.rounds.length === 1 ? "round" : "rounds"}`, mark: "#" });

  return (
    <>
      <ScreenHeader glyph="夜" title="Tonight" onBack={onBack} backLabel="Back to Game Night" />
      <Title center sub={`${players.length} players · kept until the app closes`}>
        Tonight, so far
      </Title>
      {games.length === 0 ? (
        <Glass style={{ marginTop: 16, padding: 20, textAlign: "center" }}>
          <Note size={24}>Nothing yet: go and play something!</Note>
        </Glass>
      ) : (
        <Glass as="div" style={{ marginTop: 12, padding: "0 14px" }}>
          <ul aria-label="Games played" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {games.map((g, i) => (
              <li key={g.name} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 56, borderBottom: i === games.length - 1 ? "none" : "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.08)" }}>
                <Ivory w={30} h={38}>
                  <span style={{ fontSize: 15, fontWeight: 800 }}>{g.mark}</span>
                </Ivory>
                <span style={{ display: "flex", flexDirection: "column" }}>
                  <span style={{ fontSize: 15, fontWeight: 700 }}>{g.name}</span>
                  <span style={{ fontSize: 13, color: INK_DIM }}>{g.line}</span>
                </span>
              </li>
            ))}
          </ul>
        </Glass>
      )}

      {awards.length > 0 && (
        <>
          <SectionLabel>Tonight's awards</SectionLabel>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {awards.map((a, i) => (
              <div key={a.title} style={{ flex: "1 1 120px", minWidth: 0, background: "#fbf7ea", color: "#1f2430", borderRadius: 14, boxShadow: "0 5px 0 #c9bd98, 0 10px 20px rgba(var(--th-lo-rgb, 0,0,0), 0.35)", padding: "12px 10px", display: "flex", flexDirection: "column", alignItems: "center", gap: 3, textAlign: "center", transform: `rotate(${[-3, 2, -2][i % 3]}deg)` }}>
                <span style={{ width: 28, height: 28, borderRadius: "50%", background: a.colour, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800 }}>{Array.from(a.who)[0]?.toUpperCase()}</span>
                <span style={{ fontSize: 12, fontWeight: 700 }}>{a.title}</span>
                <span style={{ fontSize: 15, fontWeight: 800, fontFamily: SERIF }}>{a.who}</span>
                <Note colour="#8a5a0b" size={17}>
                  {a.why}
                </Note>
              </div>
            ))}
          </div>
        </>
      )}

      {players.length > 0 && Object.keys(imposter.scores).length > 0 && (
        <>
          <SectionLabel>Imposter scores</SectionLabel>
          <Glass style={{ padding: "8px 14px", display: "flex", gap: 10, flexWrap: "wrap" }}>
            {players.map((p) => (
              <span key={p.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", background: colourOf(p) }} />
                <span style={{ fontSize: 14 }}>{p.name}</span>
                <Note size={24}>{imposter.scores[p.id] ?? 0}</Note>
              </span>
            ))}
          </Glass>
        </>
      )}
    </>
  );
}

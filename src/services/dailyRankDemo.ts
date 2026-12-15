import { today as todayDate } from "../data/catalog";
import { setDailyRankBackend, type DailyRankEntry } from "./dailyRank";

const KEY = "wordquest.rankingDemo";

/**
 * Só em desenvolvimento: ranking de mentira para ver as telas sem as
 * Functions. Liga com `?ranking-demo` na URL e continua ligado nas recargas
 * desta aba (sessionStorage); `?ranking-demo=0` desliga.
 */
export function maybeDailyRankDemo() {
  const flag = new URLSearchParams(location.search).get("ranking-demo");
  if (flag === "0") sessionStorage.removeItem(KEY);
  else if (flag !== null) sessionStorage.setItem(KEY, "1");
  if (!sessionStorage.getItem(KEY)) return;
  const names = ["Beto", "Lia", "Nina", "Caio", "Maya", "Duda", "Leo"];
  const more = ["Rita", "Kaio", "Eva", "Ana", "Rui", "Téo"];
  const avatars = ["raposa", "panda", "coruja", "jogador"];
  const today: DailyRankEntry[] = [...names, ...more].map((name, i) => ({
    uid: `demo${i}`,
    name,
    avatar: avatars[i % avatars.length],
    score: 44 - i * 2,
    ms: 100_000 + i,
  }));
  today.push({ uid: "me", name: "Você", avatar: "panda", score: 18 });
  const yesterday: DailyRankEntry[] = [
    { uid: "y1", name: "Bia", avatar: "panda", score: 50 },
    { uid: "y2", name: "Gui", avatar: "jogador", score: 47 },
    { uid: "y3", name: "Lu", avatar: "coruja", score: 41 },
  ];
  const day = (date: string) => (date === todayDate() ? today : yesterday);
  setDailyRankBackend({
    uid: async () => "me",
    start: async () => ({ ranked: true }),
    finish: async () => ({ rank: 14, size: 120 }),
    top: async (_lang, date, n) => day(date).slice(0, n),
    atLeast: async (_lang, date, score) =>
      day(date).filter((r) => r.score >= score),
    count: async (_lang, date) => (day(date) === today ? 120 : 85),
    result: async () => null,
  });
}

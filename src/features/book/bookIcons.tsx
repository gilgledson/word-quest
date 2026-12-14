/**
 * Ícones do Grande Livro (referência visual: docs/referencias/livro/telas-livro-chatgpt.png):
 * selo de raridade em pílula com ícone e o ícone de cada coleção.
 */
import {
  Apple,
  Briefcase,
  Circle,
  Crown,
  Diamond,
  FlaskConical,
  Gem,
  GraduationCap,
  HeartPulse,
  House,
  Leaf,
  MapPin,
  Package,
  Palette,
  PawPrint,
  Smile,
  Star,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { bookT as t } from "../../i18n/book";

export const RARITY_CLASS = ["common", "uncommon", "rare", "epic", "legendary"];
const RARITY_ICON: LucideIcon[] = [Circle, Diamond, Star, Gem, Crown];

/** Selo da raridade: pílula colorida com ícone (coroa na Lendária). */
export function RarityPill({ rarity }: { rarity: number }) {
  const Icon = RARITY_ICON[rarity] ?? Circle;
  return (
    <span className={`book-pill ${RARITY_CLASS[rarity] ?? "common"}`}>
      <Icon size={12} strokeWidth={3} fill="currentColor" aria-hidden="true" />
      {t.rarities[rarity]}
    </span>
  );
}

const COLLECTION_ICON: Record<string, { Icon: LucideIcon; color: string }> = {
  animals: { Icon: PawPrint, color: "#e0892b" },
  nature: { Icon: Leaf, color: "#3f9a3a" },
  food: { Icon: Apple, color: "#d9452f" },
  home: { Icon: House, color: "#c0722d" },
  body: { Icon: HeartPulse, color: "#e0526f" },
  school: { Icon: GraduationCap, color: "#3d6fd1" },
  sports: { Icon: Trophy, color: "#e3a21a" },
  jobs: { Icon: Briefcase, color: "#8a5a2b" },
  objects: { Icon: Package, color: "#7d64c8" },
  places: { Icon: MapPin, color: "#d6453b" },
  actions: { Icon: Zap, color: "#e8a90c" },
  feelings: { Icon: Smile, color: "#e7a019" },
  science: { Icon: FlaskConical, color: "#2a9bb5" },
  culture: { Icon: Palette, color: "#b44fc0" },
};

/** Coleções com ilustração própria (docs/referencias/livro/colecoes-chatgpt.png). */
const COLLECTION_ART = new Set(Object.keys(COLLECTION_ICON));

/** Ilustração da coleção; coleção nova sem arte cai no ícone com a cor dela. */
export function CollectionIcon({
  id,
  size = 22,
}: {
  id: string;
  size?: number;
}) {
  if (COLLECTION_ART.has(id)) {
    return (
      <img
        className="book-col-icon art"
        src={`/art/livro/colecoes/${id}.webp`}
        alt=""
        aria-hidden="true"
        decoding="async"
        loading="lazy"
      />
    );
  }
  const { Icon, color } = COLLECTION_ICON[id] ?? {
    Icon: Package,
    color: "#8a5a2b",
  };
  return (
    <span
      className="book-col-icon"
      style={{ background: `${color}22`, color }}
      aria-hidden="true"
    >
      <Icon size={size} strokeWidth={2.6} />
    </span>
  );
}

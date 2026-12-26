import { create } from "zustand";
import type { TowerStock } from "../game/tower";
import type { Lang } from "../i18n";

/**
 * Estoque de grades da Torre das Palavras no idioma em uso (src/data[/<idioma>]/tower.json, gerado
 * por scripts/generate-tower.mjs). Fica fora do pacote principal: só é baixado depois da abertura,
 * em segundo plano, e as telas da torre esperam por ele.
 */
export const useTowerStock = create<{ stock?: TowerStock }>(() => ({}));

let loading: Promise<TowerStock> | undefined;
let loadedLang: Lang | undefined;

export function loadTowerStock(l: Lang) {
  if (loading && loadedLang === l) return loading;
  loadedLang = l;
  useTowerStock.setState({ stock: undefined });
  loading = (
    l === "es"
      ? import("./es/tower.json")
      : l === "fr"
        ? import("./fr/tower.json")
        : l === "en"
          ? import("./en/tower.json")
          : import("./tower.json")
  )
    .then((m) => {
      const stock = m.default as TowerStock;
      if (loadedLang === l) useTowerStock.setState({ stock });
      return stock;
    })
    .catch(() => {
      loading = undefined;
      return {};
    });
  return loading;
}

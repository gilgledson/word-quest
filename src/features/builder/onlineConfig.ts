import { competitive, makeConfig } from "../../game/builder/config";
import type { BuilderLang, PresetId } from "../../game/builder/types";

/** A mesma configuração do servidor (functions/builderOnline.js `onlineConfig`). */
export const onlineConfig = (lang: BuilderLang, preset: PresetId) =>
  competitive(makeConfig(preset, { lang, turnSeconds: null }));

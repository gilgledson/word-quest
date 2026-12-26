// Playgama e GamePix (npm run build:playgama / build:gamepix): o jogo não pode buscar nada fora do pacote, então os
// dicionários do Construtor que estão no ar vão dentro do zip, em dict/<idioma>/ (o build da
// Playgama lê de "./dict"; ver DICT_HOST em src/services/builderDictionary.ts).
import { keepLiveDicts } from "./lib/live-dicts.mjs";

const kept = await keepLiveDicts({
  host: "https://wordquest-online.web.app",
  // Pasta do build: dist-playgama (padrão) ou a passada no comando (dist-gamepix).
  hostingDir: process.argv[2] ?? "dist-playgama",
  langs: ["pt", "es", "en", "fr"],
});
// O francês só entra quando o dicionário dele estiver no ar; os outros três são obrigatórios.
if (["pt", "es", "en"].some((l) => !(l in kept)))
  throw new Error(`faltam dicionários: ${JSON.stringify(kept)}`);
console.log("dicionários no pacote:", kept);

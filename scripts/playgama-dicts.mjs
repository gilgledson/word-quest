// Playgama (npm run build:playgama): o jogo não pode buscar nada fora do pacote, então os
// dicionários do Construtor que estão no ar vão dentro do zip, em dict/<idioma>/ (o build da
// Playgama lê de "./dict"; ver DICT_HOST em src/services/builderDictionary.ts).
import { keepLiveDicts } from "./lib/live-dicts.mjs";

const kept = await keepLiveDicts({
  host: "https://wordquest-online.web.app",
  hostingDir: "dist-playgama",
  langs: ["pt", "es", "en"],
});
if (Object.keys(kept).length !== 3)
  throw new Error(`faltam dicionários: ${JSON.stringify(kept)}`);
console.log("dicionários no pacote:", kept);

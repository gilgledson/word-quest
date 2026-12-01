// GERADO por scripts/build-functions-builder.mjs a partir de src/game/builder/dictionary.ts. Não edite.
/**
 * Validação de palavras do Construtor.
 *
 * Política (igual no aparelho e na Cloud Function):
 * - maiúsculas e minúsculas tanto faz; acentos saem (Á→A, Ç→C); no espanhol o Ñ é letra própria;
 * - plurais, femininos e verbos conjugados valem (vêm da expansão do dicionário Hunspell / ENABLE);
 * - nomes próprios, siglas e abreviações não valem (o gerador descarta entradas com maiúscula);
 * - palavras ofensivas (lista do gerador + scripts/data/evitar.txt) ficam de fora;
 * - a fonte é só o dicionário publicado (nunca IA). Cada partida guarda a versão que usa.
 */
import { Dawg } from "./dawg.js";
                                                

/** Normaliza para o alfabeto das peças: sem acento, maiúscula, mantendo o Ñ. */
export const normalizeWord = (text        ) =>
  text
    .normalize("NFD")
    .replace(/(?<![nN])̃|[̀-̂̄-ͯ]/g, "")
    .normalize("NFC")
    .toUpperCase()
    .replace(/[^A-ZÑ]/g, "");

export class DawgValidator                          {
           version        ;
           dawg      ;
  constructor(dawg                    , version        ) {
    this.dawg = dawg instanceof Dawg ? dawg : new Dawg(dawg);
    this.version = version;
  }
  has(word        )          {
    return this.dawg.has(normalizeWord(word));
  }
}

/** Validador a partir de uma lista (testes e ferramentas). */
export class ListValidator                          {
           version        ;
          words             ;
  constructor(words                  , version = "lista") {
    this.words = new Set([...words].map(normalizeWord));
    this.version = version;
  }
  has(word        )          {
    return this.words.has(normalizeWord(word));
  }
}

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Layout } from "../components/Layout";
import { Home, Profile } from "../features/pages";
import {
  artLang,
  changeLang,
  choosableLangs,
  contentLang,
  serverLang,
  FRENCH_SERVER_READY,
  frenchServerReady,
  setFrenchServer,
  deviceLang,
  FRENCH_READY,
  locale,
  num,
  setLang,
  tr,
} from "../i18n";
import { PLAYER_AVATARS } from "../game/avatars";
import { resultText } from "../i18n/result";
import { initialPlayer } from "../services/repository";
import { usePlayer } from "../stores/player";
import { messageFor } from "../../functions/lib.js";
import { leagueLangOf } from "../../functions/league.js";
import { dailyLangOf } from "../../functions/dailyRank.js";
import { chaveTema } from "../../functions/temaIA.js";
import { tutorialGame, tutorialWords } from "../features/builder/tutorial";
import { letterPoints } from "../game/builder/config";

vi.mock("../i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../i18n")>()),
  changeLang: vi.fn(),
}));

afterEach(() => {
  cleanup();
  setLang("pt");
  vi.unstubAllGlobals();
  vi.mocked(changeLang).mockClear();
});

const fresh = () =>
  usePlayer.setState({ player: structuredClone(initialPlayer), ready: true });

describe("Francês", () => {
  it("fica escondido enquanto não tem conteúdo próprio", () => {
    expect(FRENCH_READY).toBe(false);
    vi.stubGlobal("navigator", { languages: ["fr-FR"], language: "fr-FR" });
    expect(deviceLang()).toBe("en");
    expect(choosableLangs()).toEqual(["pt", "en", "es"]);
  });

  it("quem já está em francês vê a opção Français marcada e pode sair dela", () => {
    setLang("fr");
    expect(choosableLangs()).toEqual(["pt", "en", "es", "fr"]);
    fresh();
    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Réglages" }));
    expect(screen.getByRole("button", { name: "Français" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(changeLang).toHaveBeenCalledWith("en");
  });

  it("locale, números e título; servidor e artes vêm do inglês", () => {
    setLang("fr");
    expect(locale()).toBe("fr-FR");
    expect(document.documentElement.lang).toBe("fr");
    expect(document.title).toBe("WordQuest — Le Voyage des Mots");
    expect(num(1234)).toBe((1234).toLocaleString("fr-FR"));
    expect(tr("a", "b", "c", "d")).toBe("d");
    expect(contentLang()).toBe("fr");
    expect(serverLang()).toBe("en");
    expect(artLang()).toBe("en");
    setLang("es");
    expect(serverLang()).toBe("es");
  });

  it("com o servidor em francês publicado, salas, liga e Construtor passam a ser os do francês", () => {
    setLang("fr");
    expect(FRENCH_SERVER_READY).toBe(false);
    expect(frenchServerReady()).toBe(false);
    localStorage.setItem("wordquest.frServer", "1"); // aparelho de teste
    expect(serverLang()).toBe("fr");
    localStorage.removeItem("wordquest.frServer");
    setFrenchServer(true);
    expect(serverLang()).toBe("fr");
    expect(artLang()).toBe("en"); // as artes com texto continuam as do inglês
    setFrenchServer(undefined);
    expect(serverLang()).toBe("en");
  });

  it("avisos do servidor em francês; idioma desconhecido continua em português", () => {
    const turn = {
      uid: "u",
      kind: "turn" as const,
      code: "ABCDEF",
      rival: "Léa",
    };
    expect(messageFor(turn, "fr").title).toBe(
      "À toi de jouer dans WordQuest\u00a0!",
    );
    expect(messageFor(turn, "de").title).toBe(messageFor(turn, "pt").title);
    expect(leagueLangOf("fr")).toBe("fr");
    expect(dailyLangOf("fr")).toBe("fr");
    expect(chaveTema("Les animaux", "fr")).toBe("les-animal");
  });

  it("o tutorial do Construtor em francês usa palavras e letras do francês", () => {
    expect(tutorialWords("fr")).toEqual(["LAIT", "AVEC", "CIEL"]);
    const g = tutorialGame("fr", "teste");
    expect(g.state.config.lang).toBe("fr");
    expect(letterPoints("fr", "E")).toBe(1);
    expect(letterPoints("fr", "Z")).toBe(10);
  });

  it("a tela inicial e o menu de baixo em francês", () => {
    setLang("fr");
    fresh();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const nav = screen.getByRole("navigation");
    expect(nav).toHaveTextContent("Aventure");
    expect(nav).toHaveTextContent("Profil");
  });

  it("textos com plural e espaço antes da pontuação dupla", () => {
    setLang("fr");
    expect(PLAYER_AVATARS[0].name).toBe("Explorateur");
    expect(resultText.win).toMatch(/\u00a0!$/);
    expect(resultText.lossCost(1)).toContain("1 pièce");
    expect(resultText.lossCost(0)).toContain("0 pièce");
    expect(resultText.lossCost(5)).toContain("5 pièces");
  });
});

import { describe, expect, it } from "vitest";
import { sideNavActive } from "../components/SideNav";

const items = [
  { to: "/", also: ["/map", "/torre"] },
  { to: "/online", also: ["/construtor", "/liga"] },
  { to: "/casual" },
  { to: "/profile" },
];

describe("menu lateral da tela larga", () => {
  it("acende a Aventura só na tela inicial, no mapa e na Torre", () => {
    expect(sideNavActive(items, "/")).toBe("/");
    expect(sideNavActive(items, "/map/vila")).toBe("/");
    expect(sideNavActive(items, "/torre")).toBe("/");
  });
  it("acende o Online no duelo, no Construtor e na Liga", () => {
    expect(sideNavActive(items, "/online/procurar")).toBe("/online");
    expect(sideNavActive(items, "/construtor/online/ABC123")).toBe("/online");
    expect(sideNavActive(items, "/liga")).toBe("/online");
  });
  it("não confunde endereços que só começam igual", () => {
    expect(sideNavActive(items, "/casual/nova")).toBe("/casual");
    expect(sideNavActive(items, "/casualidade")).toBe("");
    expect(sideNavActive(items, "/credits")).toBe("");
  });
});

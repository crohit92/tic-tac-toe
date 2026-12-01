import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { saveName } from "../lib/session";
import { memoryStorage } from "../test/memoryStorage";
import { Home } from "./Home";

describe("Home screen (build spec 8.1)", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", memoryStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the name field, Create room, and a Join room code field capped at six characters", () => {
    const html = renderToStaticMarkup(<Home onEnterRoom={() => {}} />);
    expect(html).toContain('id="display-name"');
    expect(html).toContain("Create room");
    expect(html).toContain("Join room");
    expect(html).toContain('id="room-code"');
    expect(html).toContain('maxLength="6"');
    expect(html).toContain("text-transform:uppercase");
  });

  it("pre-fills the name remembered in localStorage", () => {
    saveName("Ada");
    const html = renderToStaticMarkup(<Home onEnterRoom={() => {}} />);
    expect(html).toMatch(/id="display-name"[^>]*value="Ada"/);
  });

  it("leaves the name empty when none is remembered", () => {
    const html = renderToStaticMarkup(<Home onEnterRoom={() => {}} />);
    expect(html).toMatch(/id="display-name"[^>]*value=""/);
  });
});

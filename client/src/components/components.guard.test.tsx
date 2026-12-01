// Guards for the component tests (ENG-11, ADR 0011 section 11.1). Every component in this folder has a Vitest and
// React Testing Library test, and no component test loads the realtime socket module (lib/socket.ts).
import { cleanup, render, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Board } from "./Board";
import { ClosedScreen } from "./ClosedScreen";
import { CopyCodeButton } from "./CopyCodeButton";
import { InactivityWarning } from "./InactivityWarning";
import { LeaveRoomFooter } from "./LeaveRoomFooter";
import { PlayerPanel } from "./PlayerPanel";
import { TurnBanner } from "./TurnBanner";

// If any component imported the socket module, the import below would throw and this file would fail.
vi.mock("../lib/socket", () => {
  throw new Error("component tests must not load lib/socket");
});
vi.mock("socket.io-client", () => {
  throw new Error("component tests must not load socket.io-client");
});

const HERE = dirname(fileURLToPath(import.meta.url));

function sourceFiles(): string[] {
  return readdirSync(HERE).filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"));
}

afterEach(() => {
  cleanup();
});

describe("client components (ENG-11)", () => {
  it("has a test file for every component", () => {
    const files = readdirSync(HERE);
    for (const source of sourceFiles()) {
      const testName = source.replace(/\.tsx$/, ".test.tsx");
      expect(files, `${source} has no ${testName}`).toContain(testName);
    }
  });

  it("does not import the socket module in any component or component test", () => {
    const files = readdirSync(HERE).filter((name) => name.endsWith(".tsx"));
    for (const file of files) {
      const text = readFileSync(`${HERE}/${file}`, "utf8");
      expect(text, file).not.toMatch(/from "(\.\.\/lib\/socket|\.\/socket|socket\.io-client)"/);
    }
  });

  it("renders every component with fixed props while the socket module is unavailable", () => {
    render(
      <main>
        <CopyCodeButton code="ABCDEF" prominent writeText={() => Promise.resolve()} />
        <Board
          cells={null}
          turn={null}
          myMark={null}
          phase="waiting_for_opponent"
          winningLine={null}
          onMove={() => undefined}
        />
        <PlayerPanel name="Ada" mark="X" wins={1} isYou active={false} time="01:02" />
        <TurnBanner
          phase="waiting_for_opponent"
          code="ABCDEF"
          you={{ name: "Ada", mark: "X" }}
          opponent={null}
          turn={null}
          gameStatus={null}
          winner={null}
          nextGameNumber={1}
          secondsLeft={null}
          pausedFor={null}
        />
        <InactivityWarning minutesLeft={5} />
        <LeaveRoomFooter onConfirm={() => Promise.resolve(true)} />
        <ClosedScreen onReturnHome={() => undefined} />
      </main>,
    );
    expect(screen.getByRole("button", { name: "Copy code" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Leave room" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Row 1, column 1, empty" })).toBeTruthy();
  });
});

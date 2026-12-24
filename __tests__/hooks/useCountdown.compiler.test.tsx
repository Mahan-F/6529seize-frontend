import fs from "node:fs";
import path from "node:path";
import type MyStreamWaveTabsMemeSubmit from "@/components/brain/my-stream/tabs/MyStreamWaveTabsMemeSubmit";
import type * as PhoneWaveHeaderActions from "@/components/header/PhoneWaveHeaderActions";
import type { ApiWave } from "@/generated/models/ApiWave";
import { SubmissionStatus } from "@/hooks/useWave";
import { act, render, screen } from "@testing-library/react";
import ts from "typescript";

// next.config enables React Compiler (config/nextConfig.ts), but Jest does not
// run it. The compiler caches a call whose arguments stay the same, so a call
// that reads the clock itself passes in Jest and stops updating in the app.
/* eslint-disable @typescript-eslint/no-require-imports */
const babel = require("next/dist/compiled/babel/core");
const presetReact = require("next/dist/compiled/babel/preset-react");
const reactCompiler = require("babel-plugin-react-compiler");

type Modules = Readonly<Record<string, unknown>>;

const REPO_ROOT = path.resolve(__dirname, "../..");
const HOUR = 60 * 60 * 1000;

function loadCompiled<T>(relativePath: string, modules: Modules = {}): T {
  const file = path.join(REPO_ROOT, relativePath);
  const preservedJsx = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      jsx: ts.JsxEmit.Preserve,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const compiled = babel.transformSync(preservedJsx, {
    filename: path.basename(relativePath).replace(/\.tsx?$/, ".jsx"),
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ["jsx"] },
    plugins: [[reactCompiler.default ?? reactCompiler, {}]],
    presets: [[presetReact.default ?? presetReact, { runtime: "automatic" }]],
  }).code as string;
  const commonJs = ts.transpileModule(compiled, {
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exported = {} as T;
  new Function("exports", "require", commonJs)(exported, (name: string) => {
    if (name in modules) return modules[name];
    return require(
      name.startsWith(".") ? path.resolve(path.dirname(file), name) : name
    );
  });
  return exported;
}
/* eslint-enable @typescript-eslint/no-require-imports */

const compiledCountdown = loadCompiled("hooks/useCountdown.ts");

describe("Memes submission countdown compiled by React Compiler", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(Date.UTC(2026, 10, 2, 12));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("keeps the submit button's closing time current", () => {
    const now = Date.now();
    const waveInfo = {
      participation: {
        status: SubmissionStatus.ACTIVE,
        isEligible: true,
        canSubmitNow: true,
        isWithinPeriod: true,
        remainingSubmissions: null,
        startTime: now - HOUR,
        endTime: now + 7 * HOUR,
      },
    };
    const { default: SubmitButton } = loadCompiled<{
      default: typeof MyStreamWaveTabsMemeSubmit;
    }>("components/brain/my-stream/tabs/MyStreamWaveTabsMemeSubmit.tsx", {
      "@/hooks/useCountdown": compiledCountdown,
      "@/hooks/useWave": { SubmissionStatus, useWave: () => waveInfo },
    });
    render(<SubmitButton wave={{} as ApiWave} handleMemesSubmit={jest.fn()} />);
    expect(screen.queryByText(/^Closing in/)).not.toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(4 * HOUR);
    });
    expect(screen.getByText("Closing in 3h 0m")).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(2.5 * HOUR);
    });
    expect(screen.getByText("Closing in 30m")).toBeInTheDocument();
  });

  it("keeps the phone button's deadline message current", () => {
    const { HeaderDropActionButton } = loadCompiled<
      typeof PhoneWaveHeaderActions
    >("components/header/PhoneWaveHeaderActions.tsx", {
      "@/hooks/useCountdown": compiledCountdown,
    });
    render(
      <HeaderDropActionButton
        compactSubmit
        action={{
          waveId: "memes",
          canOpen: true,
          label: "Submit Work to The Memes",
          compactLabel: "Submit",
          submissionEndTime: Date.now() + 25 * HOUR,
          restrictionMessage: null,
          onOpen: jest.fn(),
        }}
      />
    );
    const button = screen.getByRole("button", { name: "Submit" });
    expect(button).not.toHaveAccessibleDescription(/Submissions close/);

    act(() => {
      jest.advanceTimersByTime(24.5 * HOUR);
    });
    expect(button).toHaveAccessibleDescription(/less than an hour/);
  });
});

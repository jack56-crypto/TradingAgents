import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseAgentFile } from "../src/agents/agent-file.ts";
import { BUILTIN_AGENTS, BUILTIN_SKILLS } from "../src/agents/builtin.generated.ts";

// builtin.generated.ts is edited by hand in this fork (its generator is not in the repo): keep it in step with specs/.
test("the desk's trader agents match their spec files", () => {
  for (const name of ["trend-trader", "reversion-trader", "news-trader"]) {
    const file = `specs/agents/${name}.md`;
    const spec = parseAgentFile(file, readFileSync(file, "utf8"));
    const built = BUILTIN_AGENTS.find((a) => a.name === name);
    expect(built).toEqual(spec);
  }
});

test("the added skills are built in", () => {
  for (const name of ["trade-ideas", "desk-meeting", "portfolio-manager"]) {
    const body = readFileSync(`specs/skills/${name}/SKILL.md`, "utf8")
      .split(/\n---\n\n/)[1]
      ?.trimEnd();
    expect(BUILTIN_SKILLS.find((s) => s.name === name)?.body).toBe(body as string);
  }
});

import { describe, expect, it, vi } from "vitest";
import { compileDslToGraph } from "@/dsl";
import { PipelineQueryError } from "../pipeline-service";
import { verifyCompiledPipeline } from "../pipeline-verifier";
import {
  buildDslRepairPrompt,
  buildDslUserPrompt,
  buildRuntimeDebugPrompt,
  extractDslFromModelOutput,
  SIFT_DSL_SYSTEM_INSTRUCTION,
} from "../gemini-dsl-prompt";
import {
  debugDslWithGemini,
  formatGeminiError,
  GeminiTimeoutError,
  generateDslWithGemini,
  isAbortError,
  isTimeoutError,
  type InteractionsClientFactory,
  type InteractionsClientLike,
  type InteractionStreamEventLike,
  type PipelineVerifierFn,
} from "../gemini-dsl-service";

async function* mockStream(
  events: InteractionStreamEventLike[],
): AsyncIterable<InteractionStreamEventLike> {
  for (const event of events) {
    yield event;
  }
}

describe("gemini-dsl-prompt", () => {
  it("extracts raw DSL from fenced and unfenced model responses", () => {
    const raw = `source "orders" is "orders.csv"`;
    expect(extractDslFromModelOutput(raw)).toBe(raw);

    const fenced = [
      "Вот ваш пайплайн:",
      "```sift",
      'source "orders" is "orders.csv"',
      'filter "paid" {',
      '  status is "paid"',
      "}",
      '"orders" to "paid"',
      "```",
    ].join("\n");
    expect(extractDslFromModelOutput(fenced)).toBe(
      [
        'source "orders" is "orders.csv"',
        'filter "paid" {',
        '  status is "paid"',
        "}",
        '"orders" to "paid"',
      ].join("\n"),
    );
  });

  it("includes datasets, custom templates, and current DSL in user prompt", () => {
    const prompt = buildDslUserPrompt("Отфильтруй оплаченные заказы", {
      mode: "modify",
      currentDsl: 'source "orders" is "orders.csv"',
      datasets: [
        {
          fileName: "orders.csv",
          sourceNodeName: "orders",
          columns: [
            { column_name: "id", column_type: "BIGINT", null: "NO" },
            { column_name: "status", column_type: "VARCHAR", null: "YES" },
          ],
        },
      ],
      customTemplates: [
        {
          id: "tpl-1",
          name: "vip_filter",
          description: "",
          params: [{ name: "min", defaultValue: "100" }],
          nodes: [],
          edges: [],
          entryNodeId: "",
          exitNodeId: "",
          updatedAt: 0,
        },
      ],
    });

    expect(prompt).toContain("orders.csv");
    expect(prompt).toContain("status: VARCHAR");
    expect(prompt).toContain("vip_filter");
    expect(prompt).toContain('source "orders" is "orders.csv"');
    expect(prompt).toContain("Отфильтруй оплаченные заказы");
  });

  it("formats compiler diagnostics into a repair prompt", () => {
    const repair = buildDslRepairPrompt(
      [{ line: 3, column: 5, message: "Неизвестный тип Cast" }],
      "replace",
    );
    expect(repair).toContain("Line 3, Col 5: Неизвестный тип Cast");
    expect(repair).toContain("COMPLETE corrected Sift DSL");
  });
});

describe("generateDslWithGemini", () => {
  it("streams valid DSL via Interactions API and returns compiled status", async () => {
    const createMock = vi.fn(async () =>
      mockStream([
        {
          event_type: "interaction.created",
          interaction: { id: "v1_inter_1" },
        },
        {
          event_type: "step.delta",
          delta: { type: "thought_summary", text: "Planning pipeline" },
        },
        {
          event_type: "step.delta",
          delta: { type: "text", text: 'source "orders" is "orders.csv"\n' },
        },
        {
          event_type: "step.delta",
          delta: {
            type: "text",
            text: 'filter "paid" {\n  status is "paid"\n}\n"orders" to "paid"',
          },
        },
        {
          event_type: "interaction.completed",
          interaction: {
            id: "v1_inter_1",
            usage: { total_tokens: 321 },
          },
        },
      ]),
    );

    const factory: InteractionsClientFactory = () =>
      ({
        interactions: { create: createMock },
      }) as unknown as InteractionsClientLike;

    const streamedChunks: string[] = [];
    const stages: string[] = [];

    const result = await generateDslWithGemini(
      {
        apiKey: "test-user-key",
        model: "gemini-4-hydrogen",
        prompt: "Отфильтруй оплаченные заказы",
        mode: "replace",
        onStageChange: (stage) => stages.push(stage),
        onStreamText: (text) => streamedChunks.push(text),
      },
      factory,
    );

    expect(result.valid).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.repairAttempts).toBe(0);
    expect(result.interactionId).toBe("v1_inter_1");
    expect(result.totalTokens).toBe(321);
    expect(result.dsl).toContain('filter "paid"');
    expect(streamedChunks.length).toBeGreaterThanOrEqual(2);
    expect(stages).toContain("thinking");
    expect(stages).toContain("generating");
    expect(stages).toContain("validating");

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-4-hydrogen",
        system_instruction: SIFT_DSL_SYSTEM_INSTRUCTION,
        store: true,
        stream: true,
      }),
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("auto-repairs invalid DSL using previous_interaction_id", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockStream([
          {
            event_type: "interaction.created",
            interaction: { id: "v1_turn_1" },
          },
          {
            event_type: "step.delta",
            delta: {
              type: "text",
              // Invalid Cast type "FLOAT" (not in allowed types)
              text: 'source "orders" is "orders.csv"\ncast "typed" {\n  amount: FLOAT\n}\n"orders" to "typed"',
            },
          },
          {
            event_type: "interaction.completed",
            interaction: { id: "v1_turn_1", usage: { total_tokens: 150 } },
          },
        ]),
      )
      .mockResolvedValueOnce(
        mockStream([
          {
            event_type: "interaction.created",
            interaction: { id: "v1_turn_2" },
          },
          {
            event_type: "step.delta",
            delta: {
              type: "text",
              text: 'source "orders" is "orders.csv"\ncast "typed" {\n  amount: DOUBLE\n}\n"orders" to "typed"',
            },
          },
          {
            event_type: "interaction.completed",
            interaction: { id: "v1_turn_2", usage: { total_tokens: 120 } },
          },
        ]),
      );

    const factory: InteractionsClientFactory = () =>
      ({
        interactions: { create: createMock },
      }) as unknown as InteractionsClientLike;

    const result = await generateDslWithGemini(
      {
        apiKey: "test-user-key",
        model: "gemini-4-neon",
        prompt: "Приведи amount к числу",
        mode: "replace",
      },
      factory,
    );

    expect(result.valid).toBe(true);
    expect(result.repairAttempts).toBe(1);
    expect(result.interactionId).toBe("v1_turn_2");
    expect(result.totalTokens).toBe(270);
    expect(result.dsl).toContain("amount: DOUBLE");

    expect(createMock).toHaveBeenCalledTimes(2);
    const secondCallParams = createMock.mock.calls[1]?.[0];
    expect(secondCallParams).toEqual(
      expect.objectContaining({
        model: "gemini-4-neon",
        previous_interaction_id: "v1_turn_1",
        system_instruction: SIFT_DSL_SYSTEM_INSTRUCTION,
      }),
    );
  });

  it("validates appended DSL together with existing DSL", async () => {
    const createMock = vi.fn(async () =>
      mockStream([
        {
          event_type: "interaction.created",
          interaction: { id: "v1_append" },
        },
        {
          event_type: "step.delta",
          delta: {
            type: "text",
            text: 'filter "paid" {\n  status is "paid"\n}\n"orders" to "paid"',
          },
        },
        {
          event_type: "interaction.completed",
          interaction: { id: "v1_append", usage: { total_tokens: 80 } },
        },
      ]),
    );

    const factory: InteractionsClientFactory = () =>
      ({
        interactions: { create: createMock },
      }) as unknown as InteractionsClientLike;

    const result = await generateDslWithGemini(
      {
        apiKey: "test-user-key",
        model: "gemini-4-hydrogen",
        prompt: "Добавь фильтр по оплаченным",
        mode: "append",
        currentDsl: 'source "orders" is "orders.csv"',
      },
      factory,
    );

    expect(result.valid).toBe(true);
    expect(result.repairAttempts).toBe(0);
  });

  it("rejects immediately when signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    const factory: InteractionsClientFactory = () =>
      ({
        interactions: {
          create: vi.fn(),
        },
      }) as unknown as InteractionsClientLike;

    await expect(
      generateDslWithGemini(
        {
          apiKey: "test-key",
          model: "gemini-4-hydrogen",
          prompt: "test",
          mode: "replace",
          signal: controller.signal,
        },
        factory,
      ),
    ).rejects.toThrow("отменена");
  });

  it("rejects with GeminiTimeoutError when request exceeds timeoutMs", async () => {
    const createMock = vi.fn(
      () => new Promise<AsyncIterable<InteractionStreamEventLike>>(() => {}),
    );

    const factory: InteractionsClientFactory = () =>
      ({
        interactions: { create: createMock },
      }) as unknown as InteractionsClientLike;

    let caught: unknown;
    try {
      await generateDslWithGemini(
        {
          apiKey: "test-key",
          model: "gemini-4-hydrogen",
          prompt: "test timeout",
          mode: "replace",
          timeoutMs: 25,
        },
        factory,
      );
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GeminiTimeoutError);
    expect(isTimeoutError(caught)).toBe(true);
    expect(isAbortError(caught)).toBe(false);
    expect(formatGeminiError(caught)).toContain("Превышено время ожидания");
  });

  it("rejects with GeminiTimeoutError when stream stalls mid-response", async () => {
    async function* stalledStream(): AsyncIterable<InteractionStreamEventLike> {
      yield {
        event_type: "interaction.created",
        interaction: { id: "v1_stall" },
      };
      await new Promise(() => {});
    }

    const factory: InteractionsClientFactory = () =>
      ({
        interactions: { create: vi.fn(async () => stalledStream()) },
      }) as unknown as InteractionsClientLike;

    await expect(
      generateDslWithGemini(
        {
          apiKey: "test-key",
          model: "gemini-4-hydrogen",
          prompt: "test stall",
          mode: "replace",
          timeoutMs: 25,
        },
        factory,
      ),
    ).rejects.toBeInstanceOf(GeminiTimeoutError);
  });

  it("formats common Gemini API errors into readable Russian messages", () => {
    expect(
      formatGeminiError(
        Object.assign(new Error("API key not valid"), { status: 401 }),
      ),
    ).toContain("Недействительный API-ключ");
    expect(
      formatGeminiError(
        Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 }),
      ),
    ).toContain("Превышен лимит");
    expect(
      formatGeminiError(
        Object.assign(new Error("Service Unavailable"), { statusCode: 503 }),
      ),
    ).toContain("503 Service Unavailable");
    expect(
      formatGeminiError(
        Object.assign(new Error("DEADLINE_EXCEEDED"), { status: 504 }),
      ),
    ).toContain("Превышено время ожидания");
    expect(formatGeminiError(new Error("Failed to fetch"))).toContain(
      "подключение к интернету",
    );
  });
});

describe("AI self-debugging & pipeline verifier", () => {
  it("verifyCompiledPipeline catches missing source files, missing inputs, and DuckDB runtime errors", async () => {
    const compiled = compileDslToGraph(
      [
        'source "orders" is "orders.csv"',
        'formula "bad_formula" {',
        '  total: "amt" * 2',
        "}",
        'filter "downstream" {',
        "  total > 10",
        "}",
        '"orders" to "bad_formula" to "downstream"',
      ].join("\n"),
    );
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    const getNodePreview = vi.fn(async (_nodes, _edges, targetId: string) => {
      if (targetId === "bad_formula") {
        throw new PipelineQueryError(
          'Binder Error: Referenced column "amt" not found!',
          'SELECT "amt" * 2 AS "total" FROM step_0',
        );
      }
      return { sql: "SELECT 1", schema: [], rows: [] };
    });

    const getInputSchemas = vi.fn(async () => ({
      in: [{ column_name: "amount", column_type: "DOUBLE", null: "YES" }],
    }));

    const verification = await verifyCompiledPipeline(
      compiled.nodes,
      compiled.edges,
      {
        availableFiles: new Set(["orders.csv"]),
        pipelineService: { getNodePreview, getInputSchemas },
      },
    );

    expect(verification.ok).toBe(false);
    expect(verification.runtimeChecked).toBe(true);
    expect(verification.issues).toHaveLength(1);
    expect(verification.issues[0]?.nodeLabel).toBe("bad_formula");
    expect(verification.issues[0]?.stage).toBe("runtime");
    expect(verification.issues[0]?.inputSchemas?.in?.[0]?.column_name).toBe(
      "amount",
    );
    // Downstream node should be skipped after upstream failure
    expect(
      getNodePreview.mock.calls.some((call) => call[2] === "downstream"),
    ).toBe(false);

    const debugPrompt = buildRuntimeDebugPrompt(verification.issues, "replace");
    expect(debugPrompt).toContain("bad_formula");
    expect(debugPrompt).toContain("amount: DOUBLE");
  });

  it("self-debugs runtime DuckDB errors automatically during generateDslWithGemini", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockStream([
          {
            event_type: "interaction.created",
            interaction: { id: "v1_gen_1" },
          },
          {
            event_type: "step.delta",
            delta: {
              type: "text",
              text: 'source "orders" is "orders.csv"\nformula "calc" {\n  tax: "amt" * 0.2\n}\n"orders" to "calc"',
            },
          },
          {
            event_type: "interaction.completed",
            interaction: { id: "v1_gen_1", usage: { total_tokens: 100 } },
          },
        ]),
      )
      .mockResolvedValueOnce(
        mockStream([
          {
            event_type: "interaction.created",
            interaction: { id: "v1_gen_2" },
          },
          {
            event_type: "step.delta",
            delta: {
              type: "text",
              text: 'source "orders" is "orders.csv"\nformula "calc" {\n  tax: "amount" * 0.2\n}\n"orders" to "calc"',
            },
          },
          {
            event_type: "interaction.completed",
            interaction: { id: "v1_gen_2", usage: { total_tokens: 90 } },
          },
        ]),
      );

    const factory: InteractionsClientFactory = () =>
      ({
        interactions: { create: createMock },
      }) as unknown as InteractionsClientLike;

    const verifyPipeline = vi.fn<PipelineVerifierFn>(async (nodes) => {
      const calcNode = nodes.find((n) => n.data.label === "calc");
      const expr =
        calcNode && calcNode.data.kind === "formula"
          ? calcNode.data.fields[0]?.expression
          : "";
      if (expr?.includes('"amt"')) {
        return {
          ok: false,
          checkedNodes: 2,
          runtimeChecked: true,
          issues: [
            {
              stage: "runtime" as const,
              nodeId: "calc",
              nodeLabel: "calc",
              nodeKind: "formula",
              message: 'Binder Error: Referenced column "amt" not found!',
              inputSchemas: {
                in: [
                  {
                    column_name: "amount",
                    column_type: "DOUBLE",
                    null: "YES",
                  },
                ],
              },
            },
          ],
        };
      }
      return {
        ok: true,
        checkedNodes: 2,
        runtimeChecked: true,
        issues: [],
      };
    });

    const result = await generateDslWithGemini(
      {
        apiKey: "test-key",
        model: "gemini-4-hydrogen",
        prompt: "Посчитай налог 20%",
        mode: "replace",
        enableSelfDebug: true,
        verifyPipeline,
      },
      factory,
    );

    expect(result.valid).toBe(true);
    expect(result.runtimeVerified).toBe(true);
    expect(result.runtimeIssues).toEqual([]);
    expect(result.repairAttempts).toBe(1);
    expect(result.dsl).toContain('"amount" * 0.2');
    expect(result.debugTrace.map((t) => t.kind)).toEqual([
      "runtime",
      "verified",
    ]);
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        previous_interaction_id: "v1_gen_1",
      }),
    );
  });

  it("debugDslWithGemini skips API call when current DSL is already clean", async () => {
    const createMock = vi.fn();
    const factory: InteractionsClientFactory = () =>
      ({
        interactions: { create: createMock },
      }) as unknown as InteractionsClientLike;

    const result = await debugDslWithGemini(
      {
        apiKey: "test-key",
        model: "gemini-4-hydrogen",
        currentDsl: 'source "orders" is "orders.csv"',
        verifyPipeline: async () => ({
          ok: true,
          checkedNodes: 1,
          runtimeChecked: true,
          issues: [],
        }),
      },
      factory,
    );

    expect(result.alreadyClean).toBe(true);
    expect(result.valid).toBe(true);
    expect(result.runtimeVerified).toBe(true);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("debugDslWithGemini diagnoses and fixes a broken existing DSL", async () => {
    const createMock = vi.fn(async () =>
      mockStream([
        {
          event_type: "interaction.created",
          interaction: { id: "v1_fix_1" },
        },
        {
          event_type: "step.delta",
          delta: {
            type: "text",
            text: 'source "orders" is "orders.csv"\ncast "typed" {\n  amount: DOUBLE\n}\n"orders" to "typed"',
          },
        },
        {
          event_type: "interaction.completed",
          interaction: { id: "v1_fix_1", usage: { total_tokens: 110 } },
        },
      ]),
    );

    const factory: InteractionsClientFactory = () =>
      ({
        interactions: { create: createMock },
      }) as unknown as InteractionsClientLike;

    const result = await debugDslWithGemini(
      {
        apiKey: "test-key",
        model: "gemini-4-hydrogen",
        currentDsl:
          'source "orders" is "orders.csv"\ncast "typed" {\n  amount: FLOAT\n}\n"orders" to "typed"',
        verifyPipeline: async () => ({
          ok: true,
          checkedNodes: 2,
          runtimeChecked: true,
          issues: [],
        }),
      },
      factory,
    );

    expect(result.valid).toBe(true);
    expect(result.runtimeVerified).toBe(true);
    expect(result.repairAttempts).toBe(1);
    expect(result.dsl).toContain("amount: DOUBLE");
    expect(createMock).toHaveBeenCalledTimes(1);
  });
});

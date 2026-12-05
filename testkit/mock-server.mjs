// Copied from pi-fluid's testkit/mock-server.mjs (MIT): the "script" scenario sends the reply the check file
// wrote, SVG fence included. Only the scenario test spells `startsWith` where the copy used a regex. A "chunked" step
// is canvas's own: it delivers the text in bursts like a provider, so a check can watch it arrive and be revealed.
import http from "node:http";
import fs from "node:fs";
const port = Number(process.env.MOCK_PORT || 18765);
const logFile = process.env.MOCK_LOG || new URL("./server.log", import.meta.url).pathname;
// one generator per request, so streams served at once burst exactly as they would alone
const seeded = (seed) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// "failOnce" steps that already failed, by script file and turn: pi drops a failed attempt from the retry's messages
const failedOnce = new Set();
const words = (n, p = "w") =>
  Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, "0")).join(" ");
const MARKDOWN = [
  "## Release notes",
  "",
  "This build makes **streaming much smoother** and fixes `renderFrame()` stalls. See [the docs](https://example.com/docs/fluid) for details.",
  "",
  "| Feature | Status |",
  "| --- | --- |",
  "| Smooth stream | **done** |",
  "| Smooth scroll | ~~planned~~ done |",
  "",
  "```ts",
  "const fps = 240;",
  "setFps(fps);",
  "```",
  "",
  "- first item with `inline code`",
  "- second item with **bold text** and a [link](https://example.com/a/very/long/path)",
  "",
  "Done. MDEND",
].join("\n");
http
  .createServer(async (req, res) => {
    if (req.method !== "POST") return res.writeHead(404).end();
    let body = "";
    for await (const c of req) body += c;
    const json = JSON.parse(body);
    // the run's prompt is the first of the user messages that start the run: pi may add its own after it (rewind's note)
    let start = json.messages.map((m) => m.role).lastIndexOf("user");
    while (json.messages[start - 1]?.role === "user") start--;
    const prompt = json.messages[start];
    const text =
      typeof prompt.content === "string"
        ? prompt.content
        : prompt.content.map((p) => p.text ?? "").join("");
    fs.appendFileSync(
      logFile,
      `request model=${json.model} effort=${json.reasoning_effort ?? "none"} prompt=${text.trim()}\n`,
    );
    // MOCK_BODIES=<file>: one JSON line per request body, for checks on the system prompt and tools a pi sent
    if (process.env.MOCK_BODIES)
      fs.appendFileSync(process.env.MOCK_BODIES, `${JSON.stringify(json)}\n`);
    const scenario = text.trim().startsWith("script ")
      ? "script"
      : /markdown/i.test(text)
        ? "markdown"
        : /think/i.test(text)
          ? "think"
          : /long/i.test(text)
            ? "long"
            : /steady/i.test(text)
              ? "steady"
              : "count";
    const rand = seeded(7);
    // "script <file.json>": [{ "text"?: string, "tools"?: [{ "name", "args" }], "fail"?: string, "failOnce"?: string }, …], one step per
    // model turn of the run; a "fail" step answers HTTP 400 with that message, a "failOnce" step only the first time
    // (then it is served as a normal step)
    let step, turn;
    if (scenario === "script") {
      const file = text.trim().split(/\s+/)[1];
      let steps;
      try {
        steps = JSON.parse(fs.readFileSync(file, "utf8"));
      } catch (error) {
        // A check whose prompt reached the wrong path would otherwise wait for a reply that never comes.
        res.writeHead(400, { "content-type": "application/json" });
        return res.end(
          JSON.stringify({ error: { message: `mock: cannot read ${file}: ${error.message}` } }),
        );
      }
      turn = json.messages.slice(start + 1).filter((m) => m.role === "assistant").length;
      step = steps[turn] ?? { text: "script finished" };
      fs.appendFileSync(logFile, `script turn ${turn}\n`);
      await sleep(100);
      const key = `${text.trim()} ${turn}`;
      const fail = step.fail ?? (step.failOnce && !failedOnce.has(key) ? step.failOnce : undefined);
      if (fail) {
        failedOnce.add(key);
        res.writeHead(400, { "content-type": "application/json" });
        return res.end(JSON.stringify({ error: { message: fail, type: "invalid_request_error" } }));
      }
    }
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    const send = (delta, finish = null, usage) =>
      res.write(
        "data: " +
          JSON.stringify({
            id: "mock",
            object: "chat.completion.chunk",
            created: 0,
            model: "burst",
            choices: [{ index: 0, delta, finish_reason: finish }],
            ...(usage ? { usage } : {}),
          }) +
          "\n\n",
      );
    send({ role: "assistant", content: "" });
    if (scenario === "script") {
      if (step.text && step.chunked) {
        // Like the bursty canned answers: ~85 characters every 300 ms, so the UI redraws between arrivals
        for (let i = 0; i < step.text.length; i += 85) {
          send({ content: step.text.slice(i, i + 85) });
          await sleep(300);
        }
      } else if (step.text) send({ content: step.text });
      (step.tools ?? []).forEach((t, i) =>
        send({
          tool_calls: [
            {
              index: i,
              id: `call_${turn}_${i}`,
              type: "function",
              function: { name: t.name, arguments: JSON.stringify(t.args) },
            },
          ],
        }),
      );
      send({}, step.tools?.length ? "tool_calls" : "stop", {
        prompt_tokens: 12,
        completion_tokens: 10,
        total_tokens: 22,
      });
      res.write("data: [DONE]\n\n");
      return res.end();
    }
    await sleep(300);
    const t0 = Date.now();
    // "steady" streams the count answer the way a smooth provider does: a few characters every ~30 ms, not bursts
    const steady = scenario === "steady";
    const burst = async (field, s) => {
      let i = 0;
      while (i < s.length) {
        const n = steady ? 6 + Math.floor(rand() * 5) : 60 + Math.floor(rand() * 50);
        send({ [field]: s.slice(i, i + n) });
        i += n;
        fs.appendFileSync(
          logFile,
          `${scenario} ${field} ${Date.now() - t0} ${Math.min(i, s.length)}\n`,
        );
        await sleep(steady ? 25 + rand() * 10 : 250 + rand() * 150);
      }
    };
    if (scenario === "think") await burst("reasoning_content", words(60, "t"));
    const prefix = (text.match(/count (\w)/) || [])[1] || "w";
    const answer =
      scenario === "markdown"
        ? MARKDOWN
        : scenario === "long"
          ? Array.from({ length: 90 }, (_, i) => `Line ${i + 1}: ${words(8, "x")}`).join("\n")
          : words(300, prefix);
    await burst("content", answer);
    send({}, "stop", {
      prompt_tokens: 12,
      completion_tokens: Math.round(answer.length / 4),
      total_tokens: 12 + Math.round(answer.length / 4),
    });
    res.write("data: [DONE]\n\n");
    res.end();
  })
  .listen(port, "127.0.0.1", () => fs.appendFileSync(logFile, "listening " + port + "\n"));

import express from "express";
import "dotenv/config";              // 读取 .env
import fetch from "node-fetch";

const app = express();
app.use(express.json());

// === 简单请求日志（用于调试 Cursor） ===
app.use((req, res, next) => {
  console.log("\n=== Incoming Request ===");
  console.log("Time:", new Date().toISOString());
  console.log("Method:", req.method);
  console.log("Path:", req.path);
  console.log("Headers:", {
    authorization: req.headers["authorization"] ? "Bearer ***" : undefined,
    "content-type": req.headers["content-type"],
    "user-agent": req.headers["user-agent"]
  });
  next();
});

// === 配置区 ====================================================

// ainft / apenft 文档里的接口地址：
//
// 示例（你文档里的那个）：
//   https://chat.ainft.com/webapi/chat/openai
//
// 建议写在环境变量里，方便以后改：
const UPSTREAM_URL =
  process.env.UPSTREAM_URL ||
  "https://chat.ainft.com/webapi/chat/openai"; // 你可以改成 apenft 文档里的地址

// Cursor / 客户端访问你这个代理的端口
const PORT = process.env.PORT || 3000;

// 你在 ainft/apenft 那边默认想用的模型名
const DEFAULT_MODEL = process.env.DEFAULT_MODEL || "gpt-5.2";

// ===============================================================

/**
 * 让 Cursor / 其他 OpenAI 客户端能正常「列模型」
 * GET /v1/models
 */
app.get("/v1/models", (req, res) => {
  res.json({
    object: "list",
    data: [
      {
        id: DEFAULT_MODEL,   // 比如 gpt-5.2
        object: "model",
        created: 0,
        owned_by: "ainft-proxy"
      }
    ]
  });
});

/**
 * 核心：OpenAI 风格的 chat completions 代理
 * POST /v1/chat/completions
 */
app.post("/v1/chat/completions", async (req, res) => {
  try {
    const authHeader = req.headers["authorization"]; // 从 Cursor 传来的 Authorization 拿 key

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        error: {
          message: "Missing or invalid Authorization header",
          type: "unauthorized"
        }
      });
    }

    // OpenAI 风格请求体
    const {
      model,
      messages,
      temperature,
      max_tokens,
      stream,
      ...rest
    } = req.body;

    console.log("Request body:", JSON.stringify(req.body));

    if (!Array.isArray(messages)) {
      return res.status(400).json({
        error: {
          message: "messages must be an array",
          type: "invalid_request_error"
        }
      });
    }

    // 转成 ainft / apenft 文档里的 body 结构
    const upstreamBody = {
      model: model || DEFAULT_MODEL,
      messages,
      // 不管下游传不传 stream，这里先固定 false，
      // 上游实际仍然用 SSE，我们后面把它收集再组装
      stream: false,
      temperature: temperature ?? 0.7,
      max_tokens: max_tokens ?? 1000,
      ...rest
    };

    console.log("Upstream URL:", UPSTREAM_URL);
    console.log("Upstream model:", DEFAULT_MODEL);

    const upstreamResponse = await fetch(UPSTREAM_URL, {
      method: "POST",
      headers: {
        Authorization: authHeader, // 原样转发：Bearer YOUR_API_KEY
        "Content-Type": "application/json"
      },
      body: JSON.stringify(upstreamBody)
    });

    console.log("Upstream status:", upstreamResponse.status);

    const raw = await upstreamResponse.text();

    if (!upstreamResponse.ok) {
      // 上游非 2xx，直接返回 error
      return res.status(upstreamResponse.status).json({
        error: {
          message: raw,
          type: "upstream_error"
        }
      });
    }

    // ===== 解析 SSE 文本，收集内容和 usage =====
    let completionText = "";
    let usage; // 上游 usage 对象
    let responseId;

    // SSE 通常用空行分块
    const blocks = raw.split(/\n\n+/);

    for (const block of blocks) {
      const lines = block
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length === 0) continue;

      let event = null;
      let data = null;

      for (const line of lines) {
        if (line.startsWith("id:")) {
          responseId = line.slice(3).trim();
        } else if (line.startsWith("event:")) {
          event = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          data = line.slice(5).trim();
        }
      }

      if (!event || data == null) continue;

      if (event === "text") {
        // data 通常是一个 JSON 字符串，比如 "Hello"、" 👋" 之类
        if (data === "\"\"") continue; // 跳过空串

        try {
          const piece = JSON.parse(data);
          if (typeof piece === "string") {
            completionText += piece;
          }
        } catch {
          // 解析失败就粗暴去掉首尾引号
          completionText += data.replace(/^"/, "").replace(/"$/, "");
        }
      }

      if (event === "usage") {
        try {
          usage = JSON.parse(data);
        } catch {
          // ignore parse error
        }
      }
    }

    // 组装 OpenAI 风格响应
    const openaiStyleResponse = {
      id: responseId || `chatcmpl-${Date.now()}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: model || DEFAULT_MODEL,
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: completionText
          },
          finish_reason: "stop"
        }
      ]
    };

    if (usage) {
      openaiStyleResponse.usage = {
        prompt_tokens: usage.inputTextTokens ?? usage.totalInputTokens ?? 0,
        completion_tokens: usage.outputTextTokens ?? usage.totalOutputTokens ?? 0,
        total_tokens:
          usage.totalTokens ??
          (usage.inputTextTokens ?? 0) + (usage.outputTextTokens ?? 0)
      };
    }

    console.log("Response to client:", openaiStyleResponse);

    return res.status(200).json(openaiStyleResponse);
  } catch (err) {
    console.error("Proxy error:", err);
    res.status(500).json({
      error: {
        message: "proxy_error: " + err.message,
        type: "proxy_error"
      }
    });
  }
});

app.listen(PORT, () => {
  console.log(`AINFT OpenAI proxy listening on port ${PORT}`);
  console.log(`Upstream URL: ${UPSTREAM_URL}`);
});
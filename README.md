### AINFT Forward Proxy（OpenAI 兼容代理）

把 **OpenAI 风格**的接口请求（主要是 `POST /v1/chat/completions`）转发到 **AINFT/APENFT** 的上游接口，并将上游的 **SSE 文本**拼装为标准的 OpenAI 响应格式，方便在各类 AI 客户端中直接使用。

### 功能特性

- **OpenAI 兼容接口**
  - `GET /v1/models`：返回一个可用模型（由 `DEFAULT_MODEL` 控制）
  - `POST /v1/chat/completions`：转发并返回 OpenAI 风格结果
- **鉴权透传**：客户端的 `Authorization: Bearer xxx` 原样转发给上游
- **可配置上游地址/端口/默认模型**：通过环境变量控制

### 快速开始（本地运行）

1. 安装依赖

```bash
npm install # 安装依赖
```

1. 配置环境变量

```bash
cp .env.example .env # 复制一份本地配置
```

1. 启动

```bash
npm start # 启动服务（默认 3000 端口）
```

启动后默认地址：

- **Base URL**：`http://localhost:3000`

### Docker Compose 一键启动

```bash
docker compose up -d --build # 构建并后台启动
```

默认映射端口在 `docker-compose.yml` 里是 `3077:3000`，所以：

- **Base URL**：`http://localhost:3077`

### 环境变量说明

在 `.env`（或容器环境变量）里配置：

- **PORT**：本服务监听端口（默认 `3000`）
- **UPSTREAM_URL**：上游接口地址（默认 `https://chat.ainft.com/webapi/chat/openai`）
- **DEFAULT_MODEL**：`/v1/models` 返回的模型名 & 请求未指定 `model` 时的默认值（默认 `gpt-5.2`）

### API 调用示例（curl）

```bash
# 这里填你的 AINFT/APENFT Key 到 Authorization 里
curl -s http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_AINFT_KEY" \
  -d '{
    "model": "gpt-5.2",
    "messages": [
      { "role": "user", "content": "你好，简单自我介绍一下。" }
    ],
    "temperature": 0.7,
    "max_tokens": 256
  }' | jq .
```

### 注意事项

- **日志**：`server.js` 会打印请求信息与请求体（调试用）。开源/生产环境建议自行删减日志，避免输出敏感内容。
- **流式输出**：当前实现会把上游 SSE 收集后再一次性返回（即对客户端表现为非 stream）。

### License

- **协议**：MIT License，详见 [LICENSE](./LICENSE)。


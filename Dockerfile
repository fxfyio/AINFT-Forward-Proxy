# 使用一个轻量级 Node 运行时
FROM node:20-alpine

# 在容器里创建工作目录
WORKDIR /app

# 先复制 package.json / package-lock.json
COPY package*.json ./

# 安装依赖（只安装生产依赖也行）
RUN npm install --only=production

# 再复制源码
COPY . .

# 对外暴露的端口（和你 server.js 里的 PORT 一致）
EXPOSE 3000

# 启动命令
CMD ["npm", "start"]
# Anton 个人网站 · 后端

Express + TypeScript + Prisma + MySQL。管理接口用密钥换一张 JWT，公开页面只读。

## 本地运行

1. 安装并启动 Docker，然后在这个目录执行 `docker compose up -d`。MySQL 映射在 `127.0.0.1:3307`，root 密码是 `anton`，库名是 `anton_website`。
2. `npm install`
3. 复制 `config/.env.example` 为 `config/.env.development`（仓库里已经带了一份本地配置）。部署前改掉 `ADMIN_KEY` 和 `JWT_SECRET`。
4. 在仓库根目录放一个 `.env`，内容一行：`DATABASE_URL=mysql://root:anton@127.0.0.1:3307/anton_website`。Prisma 命令读的是这个文件，Node 服务读的是 `config/.env.development`。
5. `npx prisma migrate dev --name init`
6. `npm run db:seed`
7. `npm run dev`

接口在 `http://127.0.0.1:3000`。本地管理密钥是 `anton-dev-key`。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/login` | 用管理密钥换 JWT |
| GET / PUT | `/api/profile` | 个人介绍 |
| GET / POST / PUT / DELETE | `/api/skills` | 技术栈 |
| GET / POST / PUT / DELETE | `/api/posts` | 帖子。`?all=1` 需要登录，才会带上草稿 |
| GET / POST / PUT / DELETE | `/api/projects` | 项目 |
| GET / POST / PUT / DELETE | `/api/games` | 游戏 |
| GET / POST / PUT / DELETE | `/api/anime` | 番剧 |
| GET / PUT | `/api/resume` | 简历正文 |
| POST / DELETE | `/api/resume/pdf` | 简历 PDF |
| POST | `/api/uploads` | 封面图片，需要登录 |
| GET | `/api/home` | 主页用的一份汇总 |

写操作都要带 `Authorization: Bearer <token>`。

# 智慧实验室环境监测平台

面向实验室运维人员的环境监测与告警系统。设备通过 HTTP 上报温度、相对湿度、CO₂ 和 PM2.5，管理端展示实时读数、历史趋势和设备状态。运维人员可以按设备范围设置规则、确认告警、记录恢复状态，并生成运行日报。

[架构与接口](docs/architecture.md) · [开发与部署](docs/deployment.md) · [性能测试](perf/scenarios.md)

## 功能

| 模块 | 使用方式 |
| --- | --- |
| 监控大屏 | 查看在线率、最新采样、历史趋势与告警分布，接收 WebSocket 更新。 |
| 设备管理 | 注册设备，维护位置和类型，停用设备或轮换设备密钥。 |
| 规则与告警 | 按全部设备、设备类型或指定编号配置阈值、持续条件与冷却窗口，跟踪告警处理状态。 |
| 运行日报 | 汇总采样、告警和重点设备。默认使用本地模板，可选接入兼容的语言模型。 |
| 设备模拟器 | 无硬件时生成连续读数与异常样本，支持测试接入和告警链路。 |

## 快速启动

准备 Node.js 22 或更高版本、pnpm 10.30.1、Docker 和支持 `--wait` 的 Compose v2。在项目根目录执行以下命令。首次启动使用新的数据卷，已有数据库的接入方式见[配置说明](docs/deployment.md#配置与已有数据)。

```sh
pnpm install --frozen-lockfile
pnpm env:init
pnpm infra:up
pnpm db:init
docker compose --env-file .env -f deploy/docker/docker-compose.yml up -d --build
```

访问 [管理端](http://127.0.0.1:8080)，使用本地 `.env` 中的 `ADMIN_USERNAME` 和 `ADMIN_PASSWORD` 登录。生成工具不会在终端展示这些值，也不会覆盖已有配置。首次创建的空库没有设备，可选择启动模拟器。

```sh
docker compose --env-file .env -f deploy/docker/docker-compose.yml --profile sim up -d --build simulator
```

在 **设备管理** 中检查模拟节点是否上线，再打开 **监控大屏** 核对读数。可通过 [网关就绪检查](http://127.0.0.1:3000/api/v1/readyz) 查看服务状态。模拟器会轮换同编号设备的密钥，仅在独立测试环境运行。

停止整套本地服务并保留数据卷。

```sh
docker compose --env-file .env -f deploy/docker/docker-compose.yml --profile sim down
```

## 源码结构

| 路径 | 职责 |
| --- | --- |
| [apps/web](apps/web) | Vue 3、Element Plus、Pinia 与 ECharts 管理端 |
| [apps/simulator](apps/simulator) | 设备模拟与批量上报 |
| [services](services) | NestJS 网关、设备、告警与分析服务 |
| [packages/shared](packages/shared) | 请求与响应类型、校验规则、消息契约 |
| [packages/common](packages/common) | 日志、监控、健康检查、RabbitMQ 与 Redis 客户端 |
| [deploy](deploy) | Docker Compose、Nginx 与 Kubernetes 清单 |
| [scripts](scripts) · [perf](perf) | 配置初始化、数据库索引、端到端测试与性能测试 |

## 开发与验证

源码开发时只需启动基础设施，分别启动后端与前端，具体命令见[本地开发](docs/deployment.md#本地开发)。提交前运行 `pnpm build` 和 `pnpm typecheck`，再在具备默认规则的独立环境运行[端到端测试](docs/deployment.md#验证与排查)。

## 配置与隐私

- 公开仓库仅保留空白的 [.env.example](.env.example)。如需手工配置，请在本地填写必填项，部署时通过环境变量或集群 Secret 注入。
- `private/` 用于本地文件，`output/` 用于生成物。Git 忽略这两个目录，Docker 仅接收编译所需文件。忽略规则不提供加密保护。
- 共享日志或截图前，移除账号、设备位置、完整请求地址和认证信息。提交前检查 `git status --short` 与 `git diff --cached --name-only`，不要强制添加本地配置。
- 默认部署用于本地开发和验证。对外开放前请配置 TLS，限制内网服务和管理接口的访问范围，检查数据保留与备份策略。

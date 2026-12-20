# 开发与部署

[返回项目主页](../README.md) · [架构与接口](architecture.md) · [压测方法](../perf/scenarios.md)

## 配置与已有数据

所有命令都在仓库根目录执行。新环境运行 `node scripts/setup-env.mjs` 生成 `.env`。需要自定义配置时，可复制 [.env.example](../.env.example) 为 `.env`，自行填入以下变量。不要把文件内容打印到日志或放进前端构建变量。

| 变量 | 用途 |
| --- | --- |
| `MONGO_INITDB_ROOT_USERNAME`、`MONGO_INITDB_ROOT_PASSWORD` | MongoDB 新数据卷的初始化账号。 |
| `RABBITMQ_DEFAULT_USER`、`RABBITMQ_DEFAULT_PASS` | RabbitMQ 初始化及本地队列检查。 |
| `MONGO_URI`、`RABBITMQ_URL`、`REDIS_URL` | 从宿主机连接中间件。Compose 使用服务名访问容器内网络。 |
| `ADMIN_USERNAME`、`ADMIN_PASSWORD` | 网关首次创建管理员，以及模拟器和测试脚本登录。 |
| `JWT_SECRET`、`DEVICE_KEY_PEPPER` | 分别用于会话签名和设备密钥摘要。使用独立随机值，并在同一服务的所有副本间保持一致。 |
| `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL` | 可选的日报生成服务。缺少配置或请求失败时使用本地模板。 |

**已有数据卷请先核对连接配置。** MongoDB 和 RabbitMQ 初始化变量只对首次初始化生效。Compose 将账号拼入连接地址，手工填写时请使用 URL 安全字符。本地连接串中的账号需与实际中间件一致。生产部署应单独配置最小权限的服务账号。

网关只在用户名不存在时创建账号。修改配置不会替换已有用户的密码。更换会话签名配置会使原登录状态失效，更换设备摘要配置后需为设备轮换密钥。迁移前请备份数据并妥善保留原配置。

## 本地开发

先安装依赖，按上节准备 `.env`。下列命令启动 MongoDB、RabbitMQ、Redis，并初始化索引、数据保留策略和默认规则。初始化脚本可重复运行，已有规则会保留。

```sh
pnpm install --frozen-lockfile
pnpm infra:up
pnpm db:init
pnpm build
```

分别在独立终端中运行各服务。请勿同时启动占用相同端口的 Compose 应用容器。

| 命令 | 作用 |
| --- | --- |
| `pnpm dev:device` | 启动设备与遥测服务 |
| `pnpm dev:alert` | 启动告警规则和消息消费者 |
| `pnpm dev:analytics` | 启动分析与日报服务 |
| `pnpm dev:gateway` | 启动统一网关 |
| `pnpm dev:web` | 启动 [Vite 管理端](http://127.0.0.1:5173) |
| `pnpm dev:sim` | 可选，网关就绪后再启动模拟器 |

后端命令会编译代码并从根目录 `.env` 读取配置。修改后端源码后重新启动对应服务。前端使用 Vite 热更新。模拟设备数量、上报周期、批量大小和异常概率分别由 `SIM_DEVICES`、`SIM_INTERVAL_MS`、`SIM_BATCH` 和 `SIM_ANOMALY_RATE` 控制。使用 `SIM_CODE_PREFIX` 避免与已有节点重名。

### 修改代码

- 请求字段、校验约束和消息定义放在 `packages/shared`，基础设施适配放在 `packages/common`。修改共享包后执行 `pnpm build:libs`，再编译依赖它的服务。
- 修改数据库初始化逻辑时，同步运行 `node scripts/k8s-init-job.mjs` 更新集群 Job 内嵌脚本。先在独立空库验证首次执行和重复执行。
- 在提交中附上可复现的验证步骤，涉及数据结构、端口或配置的修改同时更新相关文档。请勿提交真实设备标识、运行日志、压测凭据或环境文件。

## 验证与排查

先完成 `pnpm build` 和 `pnpm typecheck`。以下脚本面向独立测试库，使用默认规则。端到端测试会创建设备、写入读数和告警，日报测试会重新生成当前报告。

```sh
node --env-file=.env scripts/smoke.mjs
node --env-file=.env scripts/e2e-smoke.mjs
node --env-file=.env scripts/e2e-ingest.mjs
node --env-file=.env scripts/e2e-ws-alert.mjs
```

| 现象 | 检查顺序 |
| --- | --- |
| 页面可打开但接口报错 | 检查网关 `/api/v1/readyz`，再看各服务的就绪状态、端口与服务地址。 |
| 登录失败 | 区分首次初始化账号和库中已有账号，确认测试脚本读取的配置属于当前环境。 |
| 读数已写入但没有实时数据 | 检查 RabbitMQ 消费者和积压，核对 WebSocket 连接及代理升级配置。可用 `node --env-file=.env scripts/mq-inspect.mjs` 检查本地队列。 |
| 新规则尚未触发 | 核对启用状态、作用范围、持续条件、冷却窗口和规则缓存刷新。 |
| 日报来自本地模板 | 核对模型配置及服务可用性。诊断时仅记录状态码和请求追踪编号。 |

## Docker Compose

完整启动流程见[快速启动](../README.md#快速启动)。从宿主机访问的端口默认只绑定回环地址。使用以下命令静默检查变量完整性并查看容器状态。

```sh
docker compose --env-file .env -f deploy/docker/docker-compose.yml --profile sim config --quiet
docker compose --env-file .env -f deploy/docker/docker-compose.yml ps
```

## Kubernetes

[部署清单](../deploy/k8s) 使用 `lab` 命名空间和独立的 `lab-secret`。部署前准备可用的存储类、Ingress 控制器和用于 HPA 的资源指标服务。以下步骤适合新的本地集群。请先用 `kubectl config current-context` 核对目标集群。

1. 构建镜像。使用 Minikube 时，将镜像和清单所需的中间件镜像加载到节点。远端集群需改用该集群可拉取的镜像地址。

```sh
docker build -f deploy/docker/Dockerfile.node --build-arg SERVICE=all -t lab/node:latest .
docker build -f deploy/docker/Dockerfile.web -t lab/web:latest .
minikube image load lab/node:latest
minikube image load lab/web:latest
```

2. 为新集群生成专用连接配置，创建命名空间和 Secret。已有集群请沿用原有的密钥管理流程。配置文件中使用集群内的服务名，主机开发用的 `.env` 不能直接替代它。

```sh
node scripts/setup-env.mjs --k8s
kubectl apply -f deploy/k8s/00-namespace.yaml
kubectl -n lab create secret generic lab-secret --from-env-file=private/k8s.env
```

3. 部署资源并查看初始化 Job、工作负载和入口状态。可通过端口转发打开 [管理端](http://127.0.0.1:8080)。

```sh
kubectl apply -k deploy/k8s
kubectl -n lab get pods,job,svc,ingress,hpa
kubectl -n lab logs job/init-db
kubectl -n lab port-forward service/web 8080:80
```

MongoDB 使用持久卷，RabbitMQ 当前使用临时卷。清单中的单副本数据服务适用于功能验证。面向生产环境时需评估消息持久化、故障切换、备份恢复、网关广播和网络隔离。

## 数据出站与日志

启用模型后，分析服务会将汇总统计、匿名排名和趋势发送到指定接口，排名不携带设备编号。请先确认数据可对外发送。若要求数据留在本地，保持模型接口和密钥为空。

WebSocket 握手携带认证信息，部署代理、链路追踪工具和错误采集器时避免记录完整 URL、请求头与响应正文。只对外开放必要的 Web 入口，内部 API、指标和中间件管理端口应受网络策略保护。

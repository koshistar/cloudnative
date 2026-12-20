# 架构与接口

[返回项目主页](../README.md) · [部署指南](deployment.md)

## 服务边界

Web 管理端和模拟器使用同一个网关。网关负责用户登录、请求鉴权、反向代理和 WebSocket 连接。设备服务负责校验设备身份，告警与分析服务通过 RabbitMQ 独立消费已写入的数据。

```mermaid
flowchart LR
    Web[管理端] -->|HTTP| G[网关]
    G -->|WebSocket| Web
    D[传感器或模拟器] -->|HTTP| G
    G --> Device[设备服务]
    G --> Alert[告警服务]
    G --> Stats[分析服务]
    Device -->|遥测事件| MQ[RabbitMQ]
    MQ -->|规则判定| Alert
    MQ -->|小时聚合| Stats
    Alert -->|告警事件| MQ
    MQ -->|实时事件| G
    Alert --> R[(Redis)]
    Device --> DB[(MongoDB)]
    Alert --> DB
    Stats --> DB
    G --> DB
```

| 组件 | 默认端口 | 数据与职责 |
| --- | --- | --- |
| Web 管理端 | 5173 或 8080 | 开发环境使用 Vite，容器使用 Nginx。两者都代理 `/api` 和 `/ws`。 |
| gateway | 3000 | 保存用户、验证登录状态，转发业务请求，合并实时读数。 |
| device-service | 3001 | 管理设备及其密钥摘要，存储原始读数，支持最新值和分桶查询。 |
| alert-service | 3002 | 管理规则和告警，记录持续越界、冷却、确认与恢复。 |
| analytics-service | 3003 | 按小时聚合数据，提供概览、趋势、排名、异常统计与日报。 |

## 一条读数如何进入大屏

1. 设备携带 `X-Device-Key` 调用 `POST /api/v1/ingest`，或将多条记录放入 `items` 调用 `POST /api/v1/ingest/batch`。服务端校验设备状态、请求结构、量程和采样时间。
2. 设备服务通过 MongoDB 的 `eventId` 唯一索引去重。只有新写入的记录会刷新设备状态、发布 `telemetry.ingested`。重试同一条读数时，客户端应复用原始 `eventId`。
3. 告警服务按规则范围、比较运算符与持续条件判定。Redis 保存越界起点和冷却标记，MongoDB 的部分唯一索引限制同一设备、规则组合的未确认告警。收到新告警后，运维人员可确认和恢复。
4. 分析服务按设备和小时更新统计量。网关合并同一设备的连续读数，通过 `telemetry.batch` 推送最新状态，同时转发 `alert.created`、`alert.acked` 和 `device.status`。查询历史明细应使用遥测接口。

### 上报约定

| 字段 | 约束 |
| --- | --- |
| `eventId` | 由客户端生成，全局唯一，长度 8 至 64，仅含英文字母、数字和连字符。 |
| `ts` | ISO 8601 采样时间。与服务端时钟偏差超过 10 分钟的记录会被拒收。 |
| `metrics` | 数值对象。`temp` 为 °C，`humidity` 为 %RH，`co2` 为 ppm，`pm25` 为 µg/m³。 |
| `items` | 仅用于批量接口，一批允许 1 至 200 条记录。 |

HTTP 202 表示服务已处理上报请求。调用方还需检查 `data.accepted`、`data.duplicated` 和 `data.rejected`。请求结构或量程校验失败可能直接返回 HTTP 400。写库和消息发布分开执行，下游统计可能稍后才更新。

## API 导航

下表使用统一前缀 `/api/v1`。管理请求使用 Bearer 鉴权，设备上报使用设备密钥。用户管理接口仅供管理员使用。业务错误信息包含 `code`、`message` 和 `traceId`，排查时可用追踪编号关联各服务日志。

| 领域 | 主要接口 |
| --- | --- |
| 身份 | `POST /auth/login`、`GET /auth/me`、`GET /users` |
| 设备 | `GET /devices`、`POST /devices`、`PATCH /devices/:code`、`POST /devices/:code/rotate-key` |
| 遥测 | `GET /telemetry/latest`、`GET /telemetry`、`POST /ingest`、`POST /ingest/batch` |
| 规则 | `GET /rules`、`POST /rules`、`PATCH /rules/:id`、`DELETE /rules/:id` |
| 告警 | `GET /alerts`、`GET /alerts/summary`、`POST /alerts/:id/ack`、`POST /alerts/:id/resolve` |
| 分析 | `GET /stats/overview`、`GET /stats/trend`、`GET /stats/ranking`、`GET /stats/anomaly` |
| 日报 | `POST /reports/daily`、`GET /reports`、`GET /reports/:date` |
| 运行状态 | `GET /healthz`、`GET /readyz`、`GET /metrics` |

请求字段以 [DTO](../packages/shared/src/dto) 为准，消息名称见 [RabbitMQ 常量](../packages/shared/src/mq.ts)。存储约束见[初始化脚本](../scripts/init-db.mjs)。

## 运行边界

- 实时上报先写库再投递消息。消息中断时，告警服务定期扫描最新读数，仍可能遗漏中间状态。小时聚合没有自动重放全部历史读数的保证。
- Redis 不可用时，进程内缓存只对当前实例有效。多副本环境要监控 Redis 连通性和队列积压。
- 网关副本共享消费队列，单条事件只会交给其中一个消费者。要求所有连接获得相同推送时，应先验证多副本广播方案，同时保留 HTTP 查询作为核对途径。
- 日报使用生成时的运行汇总。指定日期用于索引报告，不能据此推断系统已重算该自然日的历史统计。

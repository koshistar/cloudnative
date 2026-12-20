# 性能测试

[返回项目主页](../README.md) · [环境准备](../docs/deployment.md)

测试用于观察网关、持久化写入和异步告警链路在相同条件下的表现。只在可写入合成数据的独立环境中运行。默认目标为 `http://127.0.0.1:3000`，使用其他测试入口时统一设置 `API_BASE`，避免把同一轮请求发送到不同环境。

## 准备测试数据

按开发指南启动服务并初始化默认规则。预处理脚本会创建专用设备 `PERF-01`，若该编号已存在则轮换其设备密钥。确认编号未被真实设备占用。

```sh
node --env-file=.env scripts/perf-setup.mjs
node --env-file=.env --env-file=private/perf.env perf/baseline.mjs
```

配置写入本地 `private/perf.env`。脚本只在进程内读取登录状态与设备密钥。登录状态失效后重新运行预处理脚本。勿把认证信息作为命令行参数传入。

## 场景与观察指标

| 场景 | 测量对象 | 关注点 |
| --- | --- | --- |
| `login` | 登录与密码校验 | CPU 使用率、响应分位数、错误比例 |
| `control` | 分页查询设备列表 | 控制面吞吐、认证与数据库查询开销 |
| `ingest` | 单条遥测上报 | HTTP 202 比例、写入吞吐与消息积压 |
| `query` | 指定设备的历史分桶查询 | 聚合延迟、查询范围与样本规模 |
| `alert-chain` | 触发阈值后的异步消费 | 队列排空、死信深度与重复告警 |

先以较低并发检查成功率，再调整 `--concurrency` 和 `--duration`。并发参数表示并行请求循环数量，持续参数单位为秒。查询前先上报样本，避免将空结果的性能当作实际查询性能。

```sh
node --env-file=.env --env-file=private/perf.env perf/loadtest.mjs --scenario login --concurrency 2
node --env-file=.env --env-file=private/perf.env perf/loadtest.mjs --scenario control --concurrency 4
node --env-file=.env --env-file=private/perf.env perf/loadtest.mjs --scenario ingest --concurrency 4
node --env-file=.env --env-file=private/perf.env perf/loadtest.mjs --scenario query --concurrency 4
node --env-file=.env --env-file=private/perf.env perf/alert-chain.mjs --concurrency 4
```

告警链路脚本还需要 RabbitMQ 管理接口，非默认入口可使用 `RABBIT_MGMT` 指定。观察周期应覆盖规则的持续条件。若管理接口不可用，队列指标会缺失，不能据此判定没有积压。`--reset` 会更改测试设备的未恢复告警，仅在确需重建基线时使用。

## 分析结果

- `baseline.mjs` 串行发送请求，提供低并发下的端到端耗时。`loadtest.mjs` 中的 QPS 按完成请求总数计算，包括失败请求。比较吞吐前先核对成功率与错误码。
- 记录服务副本数、资源限制、设备规模、数据量和访问入口。比较改动前后的表现时，保持其余条件一致，分别观察 P50、P95、P99 和队列深度。
- 结果保存在 `private/perf/results/`。安装 Python 和 Matplotlib 后运行 `python perf/plot-results.py`，按各场景最近保存的结果绘图。如在结果目录下的 `_history/` 中保留了可比的基线文件，图中会增加对照面板。
- 对外分享前移除主机、账号、设备编号和原始请求数据，仅保留必要的环境说明与汇总结果。

#!/usr/bin/env python
"""由 private/perf/results/*.json 生成吞吐对比图 private/perf/results/throughput.png。

用法： python perf/plot-results.py
依赖： matplotlib（Anaconda 自带）。中文字体优先 Microsoft YaHei / SimHei。
"""
import glob
import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager

for name in ("Microsoft YaHei", "SimHei", "Noto Sans CJK SC", "Source Han Sans SC"):
    try:
        font_manager.findfont(name, fallback_to_default=False)
        plt.rcParams["font.sans-serif"] = [name]
        break
    except Exception:
        continue
plt.rcParams["axes.unicode_minus"] = False

RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "private", "perf", "results")
LABELS = {"control": "控制面查询", "ingest": "遥测上报", "query": "时序查询", "login": "登录"}
ORDER = ["control", "query", "ingest", "login"]


def load(pattern: str):
    """取匹配文件中最新的一个。"""
    files = glob.glob(os.path.join(RES, pattern))
    if not files:
        return None
    with open(max(files, key=os.path.getmtime), encoding="utf-8-sig") as f:
        return json.load(f)


def main() -> int:
    cur = {k: load(f"{k}-*.json") for k in ORDER}
    old = {k: load(os.path.join("_history", f"{k}-*.json")) for k in ORDER}

    if not any(cur.values()):
        sys.exit("请先运行 perf/loadtest.mjs 生成压测数据")
    keys2 = [k for k in ORDER if cur[k] and old[k]]
    fig = plt.figure(figsize=(13.6 if keys2 else 7, 5.2))
    axes = fig.subplots(1, 2 if keys2 else 1, squeeze=False)[0]

    # 左：本轮吞吐 + P99
    ax = axes[0]
    keys = [k for k in ORDER if cur[k]]
    qps = [cur[k]["qps"] for k in keys]
    p99 = [cur[k]["latencyMs"]["p99"] for k in keys]
    bars = ax.bar([LABELS[k] for k in keys], qps, color="#3b7dd8", width=0.58)
    for b, q, p in zip(bars, qps, p99):
        ax.text(b.get_x() + b.get_width() / 2, q * 1.02, f"{q:.1f} QPS\nP99 {p:.0f}ms",
                ha="center", va="bottom", fontsize=9.5)
    ax.set_title("各场景最近一次压测的吞吐与 P99 延迟", fontsize=12)
    ax.set_ylabel("吞吐 QPS")
    ax.set_ylim(0, max(1, max(qps)) * 1.32)
    ax.grid(axis="y", ls=":", alpha=0.55)

    if keys2:
        ax2 = axes[1]
        x = range(len(keys2))
        w = 0.36
        v1 = [old[k]["qps"] for k in keys2]
        v2 = [cur[k]["qps"] for k in keys2]
        ax2.bar([i - w / 2 for i in x], v1, w, label="基线", color="#9db8e0")
        ax2.bar([i + w / 2 for i in x], v2, w, label="最近一次测试", color="#2f6fc4")
        for i, (a, b) in enumerate(zip(v1, v2)):
            if not a:
                continue
            d = (b - a) / a * 100
            ax2.text(i, max(a, b) * 1.03, f"{d:+.1f}%", ha="center", fontsize=9,
                     color="#c0392b" if d < 0 else "#1e8449")
        ax2.set_xticks(list(x))
        ax2.set_xticklabels([LABELS[k] for k in keys2])
        ax2.set_title("同场景吞吐对比", fontsize=12)
        ax2.set_ylabel("吞吐 QPS")
        ax2.set_ylim(0, max(1, max(v1 + v2)) * 1.2)
        ax2.legend(fontsize=9, loc="upper right")
        ax2.grid(axis="y", ls=":", alpha=0.55)

    fig.suptitle("智慧实验室环境监测平台 · 接口压测", fontsize=13)
    fig.tight_layout(rect=(0, 0, 1, 0.94))
    out = os.path.join(RES, "throughput.png")
    fig.savefig(out, dpi=150)
    print("saved", out, os.path.getsize(out), "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())

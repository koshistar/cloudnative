#!/usr/bin/env node
/**
 * 固化 K8s 初始化 Job：把 scripts/init-db.mjs 通过 ConfigMap 挂进集群执行一次。
 * 生成 deploy/k8s/50-init-job.yaml，避免每次手敲长长的 --overrides。
 *
 * 用法：node scripts/k8s-init-job.mjs   （会读取 scripts/init-db.mjs 内联成 ConfigMap）
 * 然后：kubectl apply -f deploy/k8s/50-init-job.yaml
 *      kubectl -n lab logs job/init-db -f
 *      kubectl -n lab delete job init-db   （Job 不可重跑，改完要删了重建）
 */
import fs from "node:fs";

const script = fs.readFileSync("scripts/init-db.mjs", "utf8");
const yaml = `# 由 scripts/k8s-init-job.mjs 生成，请勿手改。
# 作用：在集群内执行一次数据库初始化（建集合、建索引、写入 4 条默认规则）。
# ConfigMap 挂载初始化脚本，复用服务镜像内的 mongoose 依赖。
# 为什么挂在 /app/k8s-scripts 而不是 /scripts：Node 的 ESM 解析是从脚本所在目录
# 逐级向上找 node_modules，挂到根目录 /scripts 会找不到 /app/node_modules 里的 mongoose。
apiVersion: v1
kind: ConfigMap
metadata:
  name: init-db-script
  namespace: lab
data:
  init-db.mjs: |
${script.split("\n").map((l) => "    " + l).join("\n")}
---
apiVersion: batch/v1
kind: Job
metadata:
  name: init-db
  namespace: lab
spec:
  backoffLimit: 3
  ttlSecondsAfterFinished: 86400
  template:
    spec:
      restartPolicy: Never
      securityContext:
        runAsNonRoot: true
        runAsUser: 100
        runAsGroup: 101
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: init-db
          image: lab/node:latest
          imagePullPolicy: IfNotPresent
          command: ["node", "/app/k8s-scripts/init-db.mjs"]
          env:
            - { name: MONGO_URI, valueFrom: { secretKeyRef: { name: lab-secret, key: MONGO_URI } } }
          volumeMounts:
            - name: script
              mountPath: /app/k8s-scripts
          resources:
            requests: { cpu: 100m, memory: 128Mi }
            limits: { cpu: 500m, memory: 256Mi }
      volumes:
        - name: script
          configMap:
            name: init-db-script
`;
fs.writeFileSync("deploy/k8s/50-init-job.yaml", yaml);
console.log("已生成 deploy/k8s/50-init-job.yaml，" + yaml.split("\n").length + " 行");

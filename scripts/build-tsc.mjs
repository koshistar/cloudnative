#!/usr/bin/env node
/**
 * 使用 TypeScript Compiler API 在当前进程中编译指定的 tsconfig。
 * 用法：node scripts/build-tsc.mjs <tsconfig...>
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const ts = require(path.resolve("node_modules/typescript"));

const configs = process.argv.slice(2);
if (!configs.length) {
  console.error("用法: node scripts/build-tsc.mjs <tsconfig.json> [...]");
  process.exit(2);
}

let failed = 0;
for (const cfgPath of configs) {
  const abs = path.resolve(cfgPath);
  const read = ts.readConfigFile(abs, (p) => readFileSync(p, "utf8"));
  if (read.error) {
    console.error(`[${cfgPath}] 读取失败: ${ts.flattenDiagnosticMessageText(read.error.messageText, " ")}`);
    failed++;
    continue;
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(abs), undefined, abs);
  // incremental 在无 tsBuildInfoFile 时会报错，这里显式关闭
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: { ...parsed.options, incremental: false, noEmitOnError: false } });
  const emitResult = program.emit();
  const diagnostics = [...ts.getPreEmitDiagnostics(program), ...emitResult.diagnostics];
  if (diagnostics.length) {
    failed++;
    for (const d of diagnostics) {
      const msg = ts.flattenDiagnosticMessageText(d.messageText, "\n");
      if (d.file) {
        const { line, character } = d.file.getLineAndCharacterOfPosition(d.start ?? 0);
        console.error(`${path.relative(process.cwd(), d.file.fileName)}(${line + 1},${character + 1}): TS${d.code}: ${msg}`);
      } else {
        console.error(`TS${d.code}: ${msg}`);
      }
    }
  }
  console.log(`[${cfgPath}] diagnostic=${diagnostics.length} emitSkipped=${emitResult.emitSkipped}`);
}
process.exit(failed ? 1 : 0);

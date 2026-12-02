import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * 渲染端模块边界检查：从渲染端入口出发递归解析相对导入，收集整个模块图里的「外部依赖」
 * （非相对路径的导入说明符）。渲染端运行在浏览器环境，只应依赖白名单内的包；
 * 任何 Node 内置模块（node:fs 等）或主进程专用包（electron、electron-log/main）混入，
 * 都会让开发模式下的入口模块整体崩溃（生产构建靠摇树优化掩盖，更难发现）。
 * 背景：渲染端 hook 曾从 core/subtitles/edit-project-io.ts 导入一个常量，顺带把 node:fs 拉进了模块图。
 */

/** 渲染端允许依赖的外部包（非相对导入说明符须等于其中之一，或是其子路径） */
const ALLOWED_EXTERNAL: readonly string[] = ['react', 'react-dom']

const TESTS_DIR: string = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT: string = path.resolve(TESTS_DIR, '..')
const RENDERER_ENTRY: string = path.resolve(PROJECT_ROOT, 'src/renderer/src/main.tsx')

/** 一处违规：哪个源码文件引入了哪个外部说明符 */
type Violation = {
  readonly file: string
  readonly specifier: string
}

/** 匹配静态导入 / 再导出（含 type-only）与动态导入的说明符 */
const IMPORT_PATTERN: RegExp = /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g

/** 相对说明符 → 实际源码文件（尝试 .ts / .tsx / 目录 index）；样式等非脚本资源返回 undefined */
const resolveRelative = (fromFile: string, specifier: string): string | undefined => {
  const base: string = path.resolve(path.dirname(fromFile), specifier)
  const candidates: readonly string[] = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx')
  ]
  return candidates.find((candidate) =>
    (candidate.endsWith('.ts') || candidate.endsWith('.tsx')) && existsSync(candidate))
}

const isAllowedExternal = (specifier: string): boolean =>
  ALLOWED_EXTERNAL.some((allowed) => specifier === allowed || specifier.startsWith(`${allowed}/`))

/** 广度优先遍历入口可达的全部源码文件，收集不在白名单内的外部导入 */
const collectExternalViolations = (entry: string): readonly Violation[] => {
  const visited = new Set<string>()
  const queue: string[] = [entry]
  const violations: Violation[] = []
  while (queue.length > 0) {
    const current: string | undefined = queue.pop()
    if (current === undefined || visited.has(current)) {
      continue
    }
    visited.add(current)
    const source: string = readFileSync(current, 'utf8')
    for (const match of source.matchAll(IMPORT_PATTERN)) {
      const specifier: string | undefined = match[1] ?? match[2]
      if (specifier === undefined) {
        continue
      }
      if (specifier.startsWith('.')) {
        const resolved: string | undefined = resolveRelative(current, specifier)
        if (resolved !== undefined) {
          queue.push(resolved)
        }
        continue
      }
      if (!isAllowedExternal(specifier)) {
        violations.push({ file: path.relative(PROJECT_ROOT, current), specifier })
      }
    }
  }
  return violations
}

describe('渲染端模块边界', () => {
  it('入口可达的整个模块图只依赖白名单内的外部包（不得混入 Node 内置模块 / electron / 主进程专用包）', () => {
    const violations: readonly Violation[] = collectExternalViolations(RENDERER_ENTRY)
    expect(violations.map((item) => `${item.file} → ${item.specifier}`)).toEqual([])
  })
})

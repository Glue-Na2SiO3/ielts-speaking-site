// 从 web/data.js 导出题库 JSON，供后端灌库使用
// 用法：node tools/export_seed.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(process.cwd());
const src = fs.readFileSync(path.join(root, 'web', 'data.js'), 'utf8');

const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(
  src + '\n;globalThis.__SEED = { NOTES, EXPRESSIONS, PART1, PART2, PART3 };',
  sandbox,
  { filename: 'data.js' }
);

const seed = sandbox.__SEED;
const out = {
  generated_at: new Date().toISOString(),
  notes: seed.NOTES,
  expressions: seed.EXPRESSIONS,
  part1: seed.PART1,
  part2: seed.PART2,
  part3: seed.PART3
};

const target = path.join(root, 'server', 'seed.json');
fs.writeFileSync(target, JSON.stringify(out, null, 1), 'utf8');

const count = (list, withQs) =>
  list.reduce((n, t) => n + (withQs ? (t.qs ? t.qs.length : 1) : 1), 0);

console.log('已写出', target);
console.log('Part 1 主题', seed.PART1.length, '题', count(seed.PART1, true));
console.log('Part 2 卡片', seed.PART2.length);
console.log('Part 3 主题', seed.PART3.length, '题', count(seed.PART3, true));

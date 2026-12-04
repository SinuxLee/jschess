/**
 * 一次性成本探针：拆开「一个节点」到底花在哪。
 * 不是测试，也不进 CI；用来给优化排优先级。跑完即可删。
 */
import { Position, fromFen, isChecked, generateMoves, moveDst } from '@jschess/engine';
import { evaluate } from '../src/eval';
import { repValue } from '../src/eval';
import { seeScore } from '../src/search/see';
import { Search } from '../src/search';

const MID = '2bakcb2/1n1C1R3/9/4C4/2p1p1p2/9/2N6/6n2/3pAp1r1/4K3c w - - 0 1';
const INIT = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

function bench(name: string, iter: number, fn: () => void): number {
  for (let i = 0; i < iter / 10; i++) fn(); // 预热
  const t0 = performance.now();
  for (let i = 0; i < iter; i++) fn();
  const per = ((performance.now() - t0) / iter) * 1000; // µs
  console.log(`${name.padEnd(26)} ${per.toFixed(3)} µs/次`);
  return per;
}

for (const [label, fen] of [
  ['开局', INIT],
  ['中局', MID],
] as const) {
  console.log(`\n=== ${label} ===`);
  const pos = new Position();
  fromFen(pos, fen, isChecked);
  const out: number[] = [];
  const moves = generateMoves(pos);
  const legal: number[] = [];
  for (const mv of moves) if (pos.makeMove(mv, isChecked)) (pos.undoMakeMove(), legal.push(mv));

  const tCheck = bench('isChecked', 200_000, () => void isChecked(pos));
  const tGen = bench('generateMoves(90 格扫描)', 50_000, () => void generateMoves(pos, out));
  const tMake = bench(
    'makeMove+undo（含 2×检查）',
    50_000,
    () => void (pos.makeMove(legal[0]!, isChecked) && pos.undoMakeMove()),
  );
  const tEval = bench('evaluate', 200_000, () => void evaluate(pos));
  const tRep = bench('repValue', 200_000, () => void repValue(pos));
  const caps = legal.filter((m) => pos.squares[moveDst(m)] !== 0);
  const cap = caps[0] ?? legal[0]!;
  const tSee = caps.length
    ? bench('seeScore（一个吃子）', 50_000, () => void seeScore(pos, cap))
    : 0;

  console.log(
    `\n单节点估算：生成 ${tGen.toFixed(2)} + ${legal.length} 手 ×（走子 ${tMake.toFixed(2)} + 排序分摊）≈ ${(tGen + legal.length * tMake).toFixed(1)} µs`,
  );
  console.log(
    `叶子：evaluate ${tEval.toFixed(2)} + repValue ${tRep.toFixed(2)} + 吃子 SEE ${tSee.toFixed(2)}`,
  );
  console.log(
    `平均分支 ${legal.length}，理论上限 ≈ ${Math.round(1e6 / (tGen + legal.length * tMake))} kNPS`,
  );
}

// 真实搜索的 NPS
console.log('\n=== 实测搜索 ===');
const p = new Position();
fromFen(p, MID, isChecked);
const s = new Search(p);
const t0 = performance.now();
s.searchMain(7, 0);
const ms = performance.now() - t0;
console.log(
  `固定 d7：${ms.toFixed(0)}ms / ${s.stats.nodes} 节点 → ${Math.round(s.stats.nodes / ms)} kNPS`,
);

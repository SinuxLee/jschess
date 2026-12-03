#!/usr/bin/env bun
/**
 * 对弈赛 CLI：`bun run match --games 100 --millis 300`
 *
 * A 是当前版本，B 是冻结的 v0.7.1 基线；得分率 >50% 才说明变强了。
 */
import { playMatch } from './match';

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = Number(process.argv[i + 1]);
  return Number.isFinite(v) ? v : fallback;
}

const games = arg('games', 20);
const millis = arg('millis', 100);
const maxPlies = arg('maxPlies', 300);

const r = playMatch({
  games,
  millis,
  maxPlies,
  onGame: (g, i) => {
    const tag = g.winner === 'draw' ? '和' : g.winner === 'a' ? 'A(新)胜' : 'B(旧)胜';
    console.log(
      `#${String(i + 1).padStart(3)} ${tag.padEnd(8)} ${g.reason.padEnd(24)} ${g.plies} 步`,
    );
  },
});

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
console.log('---');
console.log(`局数 ${r.games}（每步 ${millis}ms）  A胜 ${r.winsA}  B胜 ${r.winsB}  和 ${r.draws}`);
console.log(`A 得分率 ${pct(r.scoreA)}  Elo 差 ${r.eloDiff > 0 ? '+' : ''}${r.eloDiff}`);
console.log(`耗时 ${(r.elapsedMs / 1000).toFixed(1)}s`);

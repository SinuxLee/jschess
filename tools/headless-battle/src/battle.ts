/**
 * 无头自对弈。双方都由 @jschess/ai 驱动，下到将死/无着/步数上限为止，
 * 用来验证 Position + movegen + Search + 悔棋这条链路在无 DOM 环境下能跑通。
 *
 * 它只能证明「不崩」，不能证明棋力或正确性：搜索没有种子，每次对局不同。
 * 引擎正确性由 perft 与 golden 测试把关。
 */
import { Position, fromFen, toFen, isChecked, generateMoves } from '@jschess/engine';
import { Search } from '@jschess/ai';

const INITIAL_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

export interface BattleResult {
  readonly plies: number;
  readonly finalFen: string;
  readonly terminated: 'checkmate' | 'stalemate' | 'ply-limit';
}

export async function playGame(maxPlies = 200, millisPerMove = 200): Promise<BattleResult> {
  const pos = new Position();
  fromFen(pos, INITIAL_FEN, isChecked);
  const search = new Search(pos);

  for (let ply = 0; ply < maxPlies; ply++) {
    const moves = generateMoves(pos);
    let anyLegal = false;
    for (const mv of moves) {
      if (pos.makeMove(mv, isChecked)) {
        pos.undoMakeMove();
        anyLegal = true;
        break;
      }
    }
    if (!anyLegal) {
      return {
        plies: ply,
        finalFen: toFen(pos),
        terminated: pos.inCheck() ? 'checkmate' : 'stalemate',
      };
    }
    search.searchMain(64, millisPerMove);
    if (search.bestMove === 0) {
      return { plies: ply, finalFen: toFen(pos), terminated: 'stalemate' };
    }
    const ok = pos.makeMove(search.bestMove, isChecked);
    if (!ok) throw new Error(`AI returned illegal move ${search.bestMove} at ply ${ply}`);
  }
  return { plies: maxPlies, finalFen: toFen(pos), terminated: 'ply-limit' };
}

if (import.meta.main) {
  const N = Number(process.env['BATTLE_GAMES'] ?? '5');
  for (let i = 0; i < N; i++) {
    console.log(`--- game ${i + 1}/${N} ---`);
    const r = await playGame(80, 100);
    console.log(r);
  }
}

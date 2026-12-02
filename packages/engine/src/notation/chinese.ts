/**
 * 中文记谱（中式记谱法）。
 *
 * 玩家读「炮二平五」，读不懂 ICCS 的 `B2E2`。这里把着法翻成中文，
 * 规则见 `docs/UX-COPY.md` 第 6 节，要点：
 *   - 纵线：红方从自己右侧数一~九（file = 12 - x），黑方从自己右侧数 1~9（file = x - 2）。
 *   - 平：横走，写目标纵线；进/退：直行子（车炮兵将帅）写步数，
 *     斜行子（马相仕士象）写目标纵线。
 *   - 同一纵线有两个同兵种时用「前/后」代替起始纵线（红方「前」= y 小，黑方「前」= y 大）。
 *
 * 传进来的 `pos` 必须是**走这步之前**的局面——前/后要看同线还有没有别的同名子。
 */
import { makeCoord, getX, getY } from '../primitives/coords';
import { moveSrc, moveDst } from '../primitives/move';
import { PieceType } from '../primitives/constants';
import type { Position } from '../rules/position';

const RED_NAMES: Record<number, string> = {
  [PieceType.KING]: '帅',
  [PieceType.ADVISOR]: '仕',
  [PieceType.BISHOP]: '相',
  [PieceType.KNIGHT]: '马',
  [PieceType.ROOK]: '车',
  [PieceType.CANNON]: '炮',
  [PieceType.PAWN]: '兵',
};

const BLACK_NAMES: Record<number, string> = {
  [PieceType.KING]: '将',
  [PieceType.ADVISOR]: '士',
  [PieceType.BISHOP]: '象',
  [PieceType.KNIGHT]: '马',
  [PieceType.ROOK]: '车',
  [PieceType.CANNON]: '炮',
  [PieceType.PAWN]: '卒',
};

const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const AR_NUM = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** 纵线号码：红方从右往左一~九，黑方也从自己的右侧数。取值 1..9。 */
export function fileOf(x: number, side: 0 | 1): number {
  return side === 0 ? 12 - x : x - 2;
}

function numeral(index: number, side: 0 | 1): string {
  return (side === 0 ? CN_NUM : AR_NUM)[index] ?? String(index + 1);
}

function sideOfPc(pc: number): 0 | 1 {
  return pc >= 16 ? 1 : 0;
}

/** 同纵线、同兵种、同方的所有格，按「由前到后」排序。 */
function sameFilePieces(pos: Position, src: number, side: 0 | 1, type: number): number[] {
  const x = getX(src);
  const found: number[] = [];
  for (let y = 3; y <= 12; y++) {
    const sq = makeCoord(x, y);
    const pc = pos.squares[sq] ?? 0;
    if (pc !== 0 && (pc & 7) === type && sideOfPc(pc) === side) found.push(sq);
  }
  // 前 = 更靠近对方底线：红方 y 小，黑方 y 大
  found.sort((a, b) => (side === 0 ? getY(a) - getY(b) : getY(b) - getY(a)));
  return found;
}

/** 同线多子时的「前/中/后」前缀；不需要时返回空串。 */
function positionPrefix(pos: Position, src: number, side: 0 | 1, type: number): string {
  const list = sameFilePieces(pos, src, side, type);
  if (list.length < 2) return '';
  const index = list.indexOf(src);
  if (index < 0) return '';
  if (list.length === 2) return index === 0 ? '前' : '后';
  if (list.length === 3) return ['前', '中', '后'][index]!;
  // 四兵以上：前、二、三…、后（中式记谱没有唯一标准，取最常见的写法）
  if (index === 0) return '前';
  if (index === list.length - 1) return '后';
  return numeral(index, 0);
}

/** 斜行子：写法是「目标纵线」而不是步数。 */
function isDiagonalMover(type: number): boolean {
  return type === PieceType.KNIGHT || type === PieceType.BISHOP || type === PieceType.ADVISOR;
}

/**
 * 把着法翻译成中式记谱。
 *
 * @param pos 走这步之前的局面
 * @param mv  打包后的着法
 * @returns 例如 `炮二平五` / `马八进七` / `前兵进一`；局面与着法不匹配时返回空串
 */
export function chineseMove(pos: Position, mv: number): string {
  const src = moveSrc(mv);
  const dst = moveDst(mv);
  const pc = pos.squares[src] ?? 0;
  if (pc === 0) return '';

  const side = sideOfPc(pc);
  const type = pc & 7;
  const name = (side === 0 ? RED_NAMES : BLACK_NAMES)[type];
  if (!name) return '';

  const prefix = positionPrefix(pos, src, side, type);
  const subject = prefix
    ? `${prefix}${name}`
    : `${name}${numeral(fileOf(getX(src), side) - 1, side)}`;

  const fromY = getY(src);
  const toY = getY(dst);
  const toX = getX(dst);

  if (toY === fromY) {
    return `${subject}平${numeral(fileOf(toX, side) - 1, side)}`;
  }

  // 红方向上（y 减小）为进，黑方向下（y 增大）为进
  const forward = side === 0 ? toY < fromY : toY > fromY;
  const verb = forward ? '进' : '退';
  const target = isDiagonalMover(type)
    ? numeral(fileOf(toX, side) - 1, side)
    : numeral(Math.abs(toY - fromY) - 1, side);

  return `${subject}${verb}${target}`;
}

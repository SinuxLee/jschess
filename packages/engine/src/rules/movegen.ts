/**
 * 着法生成与将军判定（纯函数）。
 *
 * `generateMoves` produces pseudo-legal moves; `Position.makeMove` filters
 * self-check. `isChecked` is used both for the self-check filter and for
 * puzzle/mate detection.
 */
import { IN_BOARD, KNIGHT_PIN } from '../primitives/tables';
import {
  KING_DELTA,
  ADVISOR_DELTA,
  KNIGHT_DELTA,
  KNIGHT_CHECK_DELTA,
} from '../primitives/constants';
import { sideTag, oppTag } from '../primitives/piece';
import { makeMove } from '../primitives/move';
import { isInFort } from '../primitives/coords';
import type { Position } from './position';

/**
 * 生成伪合法着法。
 *
 * `out` 给了就复用它（清空后填充），返回同一个数组——搜索每节点都要生成一次，
 * 复用能省掉大量短命数组。默认仍然新建，调用方无需感知。
 */
export function generateMoves(pos: Position, out: number[] = []): number[] {
  const moves = out;
  moves.length = 0;
  const sqSelf = sideTag(pos.sdPlayer);
  const sqOpp = oppTag(pos.sdPlayer);

  for (let sqSrc = 0; sqSrc < 256; sqSrc++) {
    const pc = pos.squares[sqSrc]!;
    if ((pc & sqSelf) === 0) continue;

    const type = pc & 7;

    switch (type) {
      case 0: {
        for (const delta of KING_DELTA) {
          const sqDst = sqSrc + delta;
          if (!IN_BOARD[sqDst] || !isInFort(sqDst)) continue;
          const target = pos.squares[sqDst]!;
          if ((target & sqSelf) === 0) moves.push(makeMove(sqSrc, sqDst));
        }
        break;
      }
      case 1: {
        for (const delta of ADVISOR_DELTA) {
          const sqDst = sqSrc + delta;
          if (!IN_BOARD[sqDst] || !isInFort(sqDst)) continue;
          const target = pos.squares[sqDst]!;
          if ((target & sqSelf) === 0) moves.push(makeMove(sqSrc, sqDst));
        }
        break;
      }
      case 2: {
        for (const delta of ADVISOR_DELTA) {
          const sqMid = sqSrc + delta;
          const sqDst = sqSrc + delta * 2;
          if (!IN_BOARD[sqDst]) continue;
          if (((sqDst ^ sqSrc) & 0x80) !== 0) continue;
          if (pos.squares[sqMid]! !== 0) continue;
          const target = pos.squares[sqDst]!;
          if ((target & sqSelf) === 0) moves.push(makeMove(sqSrc, sqDst));
        }
        break;
      }
      case 3: {
        for (let dir = 0; dir < 4; dir++) {
          const sqMid = sqSrc + KING_DELTA[dir]!;
          if (!IN_BOARD[sqMid] || pos.squares[sqMid]! !== 0) continue;
          for (const delta of KNIGHT_DELTA[dir]!) {
            const sqDst = sqSrc + delta;
            if (!IN_BOARD[sqDst]) continue;
            const target = pos.squares[sqDst]!;
            if ((target & sqSelf) === 0) moves.push(makeMove(sqSrc, sqDst));
          }
        }
        break;
      }
      case 4: {
        for (const delta of KING_DELTA) {
          let sqDst = sqSrc + delta;
          while (IN_BOARD[sqDst]) {
            const target = pos.squares[sqDst]!;
            if (target === 0) {
              moves.push(makeMove(sqSrc, sqDst));
            } else {
              if ((target & sqOpp) !== 0) moves.push(makeMove(sqSrc, sqDst));
              break;
            }
            sqDst += delta;
          }
        }
        break;
      }
      case 5: {
        for (const delta of KING_DELTA) {
          let sqDst = sqSrc + delta;
          while (IN_BOARD[sqDst]) {
            if (pos.squares[sqDst]! === 0) {
              moves.push(makeMove(sqSrc, sqDst));
            } else {
              break;
            }
            sqDst += delta;
          }
          sqDst += delta;
          while (IN_BOARD[sqDst]) {
            const target = pos.squares[sqDst]!;
            if (target !== 0) {
              if ((target & sqOpp) !== 0) moves.push(makeMove(sqSrc, sqDst));
              break;
            }
            sqDst += delta;
          }
        }
        break;
      }
      case 6: {
        const forward = pos.sdPlayer === 0 ? -16 : 16;
        const sqFwd = sqSrc + forward;
        if (IN_BOARD[sqFwd]) {
          const target = pos.squares[sqFwd]!;
          if ((target & sqSelf) === 0) moves.push(makeMove(sqSrc, sqFwd));
        }
        if (((sqSrc ^ (pos.sdPlayer === 0 ? 0x80 : 0)) & 0x80) !== 0) {
          for (const delta of [-1, 1]) {
            const sqLR = sqSrc + delta;
            if (IN_BOARD[sqLR]) {
              const target = pos.squares[sqLR]!;
              if ((target & sqSelf) === 0) moves.push(makeMove(sqSrc, sqLR));
            }
          }
        }
        break;
      }
      default:
        break;
    }
  }

  return moves;
}

/**
 * 只生成吃子着法。
 *
 * 静态搜索每进一个节点都要「找出所有吃子」，用 `generateMoves` 再过滤等于
 * 为了 3 个吃子生成 40 手着法。这个版本对每个子只走「能吃到子」的那条路，
 * 炮也不再生成向前平移的空着。**伪合法**（不过滤自将），与 `generateMoves` 一致。
 */
export function generateCaptures(pos: Position, out: number[] = []): number[] {
  const moves = out;
  moves.length = 0;
  const sqSelf = sideTag(pos.sdPlayer);
  const sqOpp = oppTag(pos.sdPlayer);
  const to = (sqSrc: number, sqDst: number): void => {
    moves.push(makeMove(sqSrc, sqDst));
  };

  for (let sqSrc = 0; sqSrc < 256; sqSrc++) {
    const pc = pos.squares[sqSrc]!;
    if ((pc & sqSelf) === 0) continue;

    switch (pc & 7) {
      case 0: {
        for (const delta of KING_DELTA) {
          const sqDst = sqSrc + delta;
          if (!IN_BOARD[sqDst] || !isInFort(sqDst)) continue;
          if ((pos.squares[sqDst]! & sqOpp) !== 0) to(sqSrc, sqDst);
        }
        break;
      }
      case 1: {
        for (const delta of ADVISOR_DELTA) {
          const sqDst = sqSrc + delta;
          if (!IN_BOARD[sqDst] || !isInFort(sqDst)) continue;
          if ((pos.squares[sqDst]! & sqOpp) !== 0) to(sqSrc, sqDst);
        }
        break;
      }
      case 2: {
        for (const delta of ADVISOR_DELTA) {
          const sqMid = sqSrc + delta;
          const sqDst = sqSrc + delta * 2;
          if (!IN_BOARD[sqDst] || ((sqDst ^ sqSrc) & 0x80) !== 0) continue;
          if (pos.squares[sqMid]! !== 0) continue;
          if ((pos.squares[sqDst]! & sqOpp) !== 0) to(sqSrc, sqDst);
        }
        break;
      }
      case 3: {
        for (let dir = 0; dir < 4; dir++) {
          const sqMid = sqSrc + KING_DELTA[dir]!;
          if (!IN_BOARD[sqMid] || pos.squares[sqMid]! !== 0) continue;
          for (const delta of KNIGHT_DELTA[dir]!) {
            const sqDst = sqSrc + delta;
            if (!IN_BOARD[sqDst]) continue;
            if ((pos.squares[sqDst]! & sqOpp) !== 0) to(sqSrc, sqDst);
          }
        }
        break;
      }
      case 4: {
        for (const delta of KING_DELTA) {
          let sqDst = sqSrc + delta;
          while (IN_BOARD[sqDst]) {
            const target = pos.squares[sqDst]!;
            if (target !== 0) {
              if ((target & sqOpp) !== 0) to(sqSrc, sqDst);
              break;
            }
            sqDst += delta;
          }
        }
        break;
      }
      case 5: {
        for (const delta of KING_DELTA) {
          let sqDst = sqSrc + delta;
          // 先找炮架（第一个子），再找炮架之后的第一个子
          while (IN_BOARD[sqDst] && pos.squares[sqDst]! === 0) sqDst += delta;
          if (!IN_BOARD[sqDst]) continue;
          sqDst += delta;
          while (IN_BOARD[sqDst]) {
            const target = pos.squares[sqDst]!;
            if (target !== 0) {
              if ((target & sqOpp) !== 0) to(sqSrc, sqDst);
              break;
            }
            sqDst += delta;
          }
        }
        break;
      }
      case 6: {
        const forward = pos.sdPlayer === 0 ? -16 : 16;
        const sqFwd = sqSrc + forward;
        if (IN_BOARD[sqFwd] && (pos.squares[sqFwd]! & sqOpp) !== 0) to(sqSrc, sqFwd);
        if (((sqSrc ^ (pos.sdPlayer === 0 ? 0x80 : 0)) & 0x80) !== 0) {
          for (const delta of [-1, 1]) {
            const sqDst = sqSrc + delta;
            if (IN_BOARD[sqDst] && (pos.squares[sqDst]! & sqOpp) !== 0) to(sqSrc, sqDst);
          }
        }
        break;
      }
      default:
        break;
    }
  }

  return moves;
}

export function isChecked(pos: Position): boolean {
  const sqOpp = oppTag(pos.sdPlayer);

  // 帅位由 Position 增量维护，不再每次扫 256 格
  const sqKing = pos.sdPlayer === 0 ? pos.kingRed : pos.kingBlack;
  if (sqKing < 0) return true;

  for (const delta of KING_DELTA) {
    let sq = sqKing + delta;
    while (IN_BOARD[sq]) {
      const pc = pos.squares[sq]!;
      if (pc !== 0) {
        if (pc === sqOpp + 0) return true;
        break;
      }
      sq += delta;
    }
  }

  for (let dir = 0; dir < 4; dir++) {
    for (const delta of KNIGHT_CHECK_DELTA[dir]!) {
      const sqSrc = sqKing + delta;
      if (!IN_BOARD[sqSrc]) continue;
      const pc = pos.squares[sqSrc]!;
      if (pc !== sqOpp + 3) continue;
      const pin = KNIGHT_PIN[sqKing - sqSrc + 256]!;
      if (pos.squares[sqSrc + pin]! === 0) return true;
    }
  }

  for (const delta of KING_DELTA) {
    let sq = sqKing + delta;
    let cannon = false;
    while (IN_BOARD[sq]) {
      const pc = pos.squares[sq]!;
      if (pc !== 0) {
        if (!cannon) {
          if (pc === sqOpp + 4) return true;
          cannon = true;
        } else {
          if (pc === sqOpp + 5) return true;
          break;
        }
      }
      sq += delta;
    }
  }

  const oppPawn = sqOpp + 6;
  const fwdDelta = pos.sdPlayer === 0 ? -16 : 16;
  const sqFwd = sqKing + fwdDelta;
  if (IN_BOARD[sqFwd] && pos.squares[sqFwd]! === oppPawn) return true;
  for (const delta of [-1, 1]) {
    const sqTest = sqKing + delta;
    if (IN_BOARD[sqTest] && pos.squares[sqTest]! === oppPawn) return true;
  }

  return false;
}

/**
 * 只生成「应将」着法：被将军时的合法候选集。
 *
 * 朴素做法是生成全部着法再逐个 `makeMove` 验合法性——被将时那 40 手里有 35 手
 * 根本不解将，白花 40 次走子/回退。这里先分析「谁在将、能不能垫」，再按
 * 目标格过滤：**移帅 / 吃掉攻击子 / 垫在将帅与攻击子之间**，三者合起来是
 * 合法应将的超集（多出来的由 makeMove 过滤）。
 *
 * 伪合法，与 `generateMoves` 一致。
 */
export function generateEvasions(pos: Position, out: number[] = []): number[] {
  const sqKing = pos.sdPlayer === 0 ? pos.kingRed : pos.kingBlack;
  if (sqKing < 0) {
    out.length = 0;
    return out;
  }

  // 标记「允许作为落点」的格子：攻击子所在格（可以吃）+ 将帅与滑子之间的空格
  const allowed = _evasionMask;
  // 戳用尽就清零重来（连续搜索一小时以上才会碰到，但不能不防）
  if (_evasionStamp >= 0x7fffffff) {
    allowed.fill(0);
    _evasionStamp = 0;
  }
  const stamp = ++_evasionStamp;
  const allow = (sq: number): void => {
    allowed[sq] = stamp;
  };

  const sqOpp = oppTag(pos.sdPlayer);
  const addRay = (from: number, to: number, step: number): void => {
    for (let sq = from + step; sq !== to; sq += step) allow(sq);
  };
  // 炮的「炮架」本身也可以走开——挪走炮架同样解将。这类着法没有固定落点，
  // 只能按「来源格」放行，所以单独记下来。
  const screens = _evasionScreens;
  let screenCount = 0;
  const allowScreen = (sq: number): void => {
    if (screenCount < screens.length) screens[screenCount++] = sq;
  };

  // 1) 直线：车（相邻）、炮（隔一子）、对面的将帅（飞将）
  for (const delta of KING_DELTA) {
    let sq = sqKing + delta;
    let screen = -1;
    while (IN_BOARD[sq]) {
      const pc = pos.squares[sq]!;
      if (pc !== 0) {
        if (screen < 0) {
          if (pc === sqOpp + 4 || pc === sqOpp) allow(sq);
          screen = sq;
        } else {
          if (pc === sqOpp + 5) {
            allow(sq);
            addRay(sqKing, sq, delta);
            allowScreen(screen);
          }
          break;
        }
      }
      sq += delta;
    }
    // 炮的「垫子」：即使没有炮在将，也要允许往这条线上垫——宁可多给几手，
    // 由 makeMove 过滤，也不要漏掉合法应将
    if (screen >= 0) addRay(sqKing, screen, delta);
  }

  // 2) 马：把相邻的敌马都放进来（不查蹩腿——那是「少给几手」，不是「漏着法」）
  for (let dir = 0; dir < 4; dir++) {
    for (const delta of KNIGHT_DELTA[dir]!) {
      const sqSrc = sqKing + delta;
      if (!IN_BOARD[sqSrc]) continue;
      if (pos.squares[sqSrc]! === sqOpp + 3) allow(sqSrc);
    }
  }

  // 3) 兵/卒：正前方与左右
  const oppPawn = sqOpp + 6;
  const fwd = pos.sdPlayer === 0 ? -16 : 16;
  if (IN_BOARD[sqKing + fwd] && pos.squares[sqKing + fwd]! === oppPawn) allow(sqKing + fwd);
  for (const delta of [-1, 1]) {
    const sq = sqKing + delta;
    if (IN_BOARD[sq] && pos.squares[sq]! === oppPawn) allow(sq);
  }

  // 候选：所有伪合法着法里，落点被允许的（或本身就是移帅）
  const all = _evasionScratch;
  generateMoves(pos, all);
  out.length = 0;
  for (const mv of all) {
    const src = mv & 0xff;
    const dst = mv >> 8;
    if (src === sqKing || allowed[dst] === stamp) {
      out.push(mv);
      continue;
    }
    for (let i = 0; i < screenCount; i++) {
      if (src === screens[i]) {
        out.push(mv);
        break;
      }
    }
  }
  return out;
}

/** 落点许可表用「戳」的方式复用，避免每节点清零 256 字节。 */
const _evasionMask = new Uint32Array(256);
let _evasionStamp = 0;
/** 炮架的来源格（最多四条线同时被将）。 */
const _evasionScreens = new Int32Array(4);
const _evasionScratch: number[] = [];

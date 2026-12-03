/**
 * 时间管理：把「预算」翻译成两个截止时间，并提供两个判断。
 *
 * 之前只有「每层之间看一眼表」，所以 1000ms 预算实测跑 1789ms；
 * 现在搜索内部每 1024 个节点调一次 `expired()`，超了就中止当前层。
 */
export class TimeManager {
  private _startedAt = 0;
  private _softDeadline = Infinity;
  private _hardDeadline = Infinity;
  private _budget = Infinity;

  /** 开始一次思考；`budgetMs` 为空表示不限时（bench / 分析用）。 */
  start(budgetMs?: number, now: number = Date.now()): void {
    this._startedAt = now;
    if (budgetMs === undefined || budgetMs <= 0) {
      this._softDeadline = Infinity;
      this._hardDeadline = Infinity;
      this._budget = Infinity;
      return;
    }
    this._budget = budgetMs;
    this._softDeadline = now + budgetMs;
    // 允许 15% 余量：硬停在毫秒级反而会砍掉快要算完的一层
    this._hardDeadline = now + budgetMs * 1.15;
  }

  get elapsedMs(): number {
    return Date.now() - this._startedAt;
  }

  /** 硬截止：搜索内部必须立刻返回。 */
  expired(now: number = Date.now()): boolean {
    return now >= this._hardDeadline;
  }

  /**
   * 还值不值得再开一层。
   *
   * 剩余不足 1/4 预算就不开：大概率算不完，白烧 CPU 还让玩家多等 15%。
   * 剩下足够时就开——算不完会被硬截止打断、整层结果丢弃，但赶在截止前
   * 算完就是净赚一层。
   */
  hasRoomForNext(now: number = Date.now()): boolean {
    if (this._softDeadline === Infinity) return true;
    return this._softDeadline - now >= this._budget * 0.25;
  }
}

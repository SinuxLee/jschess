/**
 * @jschess/ai — search engine + opening book.
 * Depends only on @jschess/engine. No DOM, no network.
 */
export * from './eval';
export * from './search';
// 注意要写 './book/index'：目录旁边还有个 book.json，`./book` 会被解析器
// 优先当成那个 JSON 文件，于是开局库的导出整包消失（Vite/Rollup 都这样）。
export * from './book/index';

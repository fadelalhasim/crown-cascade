/**
 * A tiny stand-in for the browser so the real Renderer can run under Node:
 * every canvas/DOM call is accepted and ignored, except text drawing, which
 * is recorded so tests can check what words would appear on screen.
 */

export const drawnText: string[] = [];

type Any = ((...a: unknown[]) => Any) & Record<string | symbol, unknown>;

/** An object that accepts any property read, call or write. */
function stub(): Any {
  const target = function () {} as unknown as Any;
  const handler: ProxyHandler<Any> = {
    get(_t, p) {
      if (p === Symbol.toPrimitive) return () => 0;
      if (p === 'then') return undefined; // not a promise
      if (p === 'fillText' || p === 'strokeText') return (text: unknown) => drawnText.push(String(text));
      if (p === 'width' || p === 'height' || p === 'clientWidth' || p === 'clientHeight') return 400;
      if (p === 'dataset') return {};
      if (p === 'style') return { setProperty() {} };
      return proxy;
    },
    apply: () => proxy,
    construct: () => proxy,
    set: () => true,
  };
  const proxy = new Proxy(target, handler) as Any;
  return proxy;
}

/** Installs the fakes on globalThis (idempotent) and returns a fake board canvas. */
export function installFakeDom(): HTMLCanvasElement {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!g.document) {
    g.document = { createElement: () => stub(), visibilityState: 'visible', addEventListener() {} };
    g.window = { devicePixelRatio: 1, setInterval, clearInterval, addEventListener() {} };
    g.HTMLCanvasElement = class {};
    g.HTMLElement = class {};
  }
  return stub() as unknown as HTMLCanvasElement;
}

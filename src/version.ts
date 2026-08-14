declare const __X509GADGETS_VERSION__: string | undefined;

export const X509GADGETS_VERSION = typeof __X509GADGETS_VERSION__ === 'string'
  ? __X509GADGETS_VERSION__
  : '0.2.1';

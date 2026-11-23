declare module 'upng-js' {
  interface UPNGModule {
    encode(imgs: ArrayBuffer[], w: number, h: number, cnum: number): ArrayBuffer;
    decode(buff: ArrayBuffer): unknown;
    toRGBA8(img: unknown): ArrayBuffer[];
  }
  const UPNG: UPNGModule;
  export default UPNG;
}

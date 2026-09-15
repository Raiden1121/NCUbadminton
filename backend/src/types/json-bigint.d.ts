declare module "json-bigint" {
  interface JsonBigOptions {
    useNativeBigInt?: boolean;
  }

  interface JsonBigParser {
    parse(value: string): unknown;
    stringify(value: unknown): string;
  }

  const JSONbig: (options?: JsonBigOptions) => JsonBigParser;
  export default JSONbig;
}


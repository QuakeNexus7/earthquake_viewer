declare module '*.wav' {
  const src: string;
  export default src;
}


interface Window {
  kmoni?: {
    fetchImage: (url: string) => Promise<{
      ok: boolean;
      status: number;
      data: Uint8Array | null;
    }>;
  };
}

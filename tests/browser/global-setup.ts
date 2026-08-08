import { createServer } from "vite";

declare const process: { env: Record<string, string | undefined> };

export default async function globalSetup(): Promise<() => Promise<void>> {
  if (process.env.PLAYWRIGHT_BASE_URL !== undefined) {
    return async () => undefined;
  }
  const server = await createServer({
    server: {
      host: "127.0.0.1",
      port: 4173,
      strictPort: true,
    },
  });

  await server.listen();

  return async () => {
    await server.close();
  };
}

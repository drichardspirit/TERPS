import { parseEnvironment } from "@longtail/schemas";
import { createWorkerServer } from "./server.js";

const environment = parseEnvironment({ ...process.env, PORT: process.env.PORT ?? "3001" });
const port = environment.PORT;

const server = createWorkerServer();

server.listen(port, "0.0.0.0", () => {
  console.info(JSON.stringify({ event: "worker_started", port }));
});

function stop(): void {
  server.close((error?: Error) => {
    if (error) {
      console.error(JSON.stringify({ event: "worker_shutdown_error", message: error.message }));
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);

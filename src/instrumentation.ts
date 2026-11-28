// Runs once when the server starts: checks a production server is safe to put online (Part 16),
// then begins the background job worker (tour and 3D building, housekeeping).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { productionProblems } = await import("./lib/prodSafety");
    const problems = productionProblems(process.env);
    if (problems.length) {
      console.error(`\n[dwaar] Refusing to start in production:\n - ${problems.join("\n - ")}\n`);
      throw new Error("Unsafe production settings (see above).");
    }
    const { startWorker } = await import("./lib/jobs");
    startWorker();
  }
}
